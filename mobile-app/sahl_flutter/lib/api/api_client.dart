import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'models.dart';

const _noAnswerText = "Can't reach the server. Check your connection and try again.";
const _noPaymentAnswerText = 'The server did not answer. Check your History before you pay again.';
const sessionEndedText = 'Your session ended. Please log in again.';

class ApiException implements Exception {
  ApiException(this.message, [this.status = 0]);

  final String message;
  final int status; // 0 means that no answer came

  @override
  String toString() => message;
}

/// The server sends {"detail": "..."} or {"field": ["..."]}.
String errorText(Object? data, int status) {
  if (data is Map) {
    if (data['detail'] != null) return data['detail'].toString();
    final lines = data.values.expand((value) => value is List ? value : [value]).join(' ');
    if (lines.isNotEmpty) return lines;
  }
  return 'Something went wrong (error $status).';
}

typedef UploadFile = ({Uint8List bytes, String name});

class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this.token,
    required this.onUnauthorized,
    http.Client? client,
    this.timeout = const Duration(seconds: 15),
  }) : _client = client ?? http.Client();

  final String Function() baseUrl;
  final String? Function() token;
  final void Function() onUnauthorized;
  final Duration timeout;
  final http.Client _client;

  Uri uri(String path) => Uri.parse('${baseUrl().replaceAll(RegExp(r'/+$'), '')}/api/$path');

  Future<Json> get(String path) => _send('GET', path);

  /// [isPayment] changes the text for a lost answer, because the money may have moved.
  Future<Json> post(String path, [Json? body, bool isPayment = false, bool useToken = true]) =>
      _send('POST', path, body: body, isPayment: isPayment, useToken: useToken);

  Future<Json> upload(String path, Map<String, String> fields, Map<String, UploadFile> files) async {
    final request = http.MultipartRequest('POST', uri(path))..fields.addAll(fields);
    for (final entry in files.entries) {
      request.files.add(http.MultipartFile.fromBytes(entry.key, entry.value.bytes,
          filename: entry.value.name));
    }
    return _decode(await _run(request, useToken: true, isPayment: false));
  }

  Future<Uint8List> bytes(String path) async {
    final response = await _run(http.Request('GET', uri(path)), useToken: true, isPayment: false);
    if (response.statusCode != 200) _decode(response);
    return response.bodyBytes;
  }

  Future<Json> _send(String method, String path,
      {Json? body, bool isPayment = false, bool useToken = true}) async {
    final request = http.Request(method, uri(path))..headers['Content-Type'] = 'application/json';
    if (body != null) request.body = jsonEncode(body);
    return _decode(await _run(request, useToken: useToken, isPayment: isPayment));
  }

  Future<http.Response> _run(http.BaseRequest request,
      {required bool useToken, required bool isPayment}) async {
    final key = useToken ? token() : null;
    if (key != null) request.headers['Authorization'] = 'Token $key';
    final http.Response response;
    try {
      response = await http.Response.fromStream(await _client.send(request).timeout(timeout))
          .timeout(timeout);
    } on Exception {
      throw ApiException(isPayment ? _noPaymentAnswerText : _noAnswerText);
    }
    if (key != null && response.statusCode == 401) {
      // a late answer for an old session must not end the new one
      if (key == token()) onUnauthorized();
      throw ApiException(sessionEndedText, 401);
    }
    return response;
  }

  Json _decode(http.Response response) {
    Object? data;
    try {
      data = jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      data = null;
    }
    if (response.statusCode >= 300) {
      throw ApiException(errorText(data, response.statusCode), response.statusCode);
    }
    if (data is! Json) throw ApiException('The server sent an unexpected answer.', response.statusCode);
    return data;
  }
}
