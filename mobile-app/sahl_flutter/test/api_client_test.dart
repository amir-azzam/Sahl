import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sahl_flutter/api/api.dart';
import 'package:sahl_flutter/api/api_client.dart';

void main() {
  late List<http.Request> log;
  late int endedSessions;

  ApiClient client(Future<http.Response> Function(http.Request) answer, {String? token = 'abc'}) =>
      ApiClient(
        baseUrl: () => 'http://server:8012/',
        token: () => token,
        onUnauthorized: () => endedSessions++,
        client: MockClient((request) {
          log.add(request);
          return answer(request);
        }),
      );

  Future<ApiException> failure(Future<Object?> call) async {
    try {
      await call;
    } on ApiException catch (e) {
      return e;
    }
    fail('no error');
  }

  setUp(() {
    log = [];
    endedSessions = 0;
  });

  test('sends the token and JSON to the right address', () async {
    await client((_) async => http.Response('{}', 200)).post('send/', {'amount': '1.00'});
    expect(log.single.url.toString(), 'http://server:8012/api/send/');
    expect(log.single.headers['Authorization'], 'Token abc');
    expect(log.single.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(log.single.body), {'amount': '1.00'});
  });

  test('login goes out without the old token', () async {
    await Api(client((_) async => http.Response('{"token":"n"}', 200))).login('01000000001', '1234');
    expect(log.single.headers.containsKey('Authorization'), isFalse);
  });

  test('401 with a token ends the session', () async {
    final error = await failure(client((_) async => http.Response('{"detail":"Invalid token."}', 401)).get('me/'));
    expect(error.status, 401);
    expect(endedSessions, 1);
  });

  test('403 gives the detail', () async {
    final error = await failure(client((_) async => http.Response('{"detail":"Locked."}', 403)).post('send/'));
    expect((error.status, error.message), (403, 'Locked.'));
    expect(endedSessions, 0);
  });

  test('400 joins the field errors', () async {
    final error = await failure(client((_) async =>
        http.Response('{"amount":["Too small."],"phone":["Too short."]}', 400)).post('send/'));
    expect(error.message, 'Too small. Too short.');
  });

  test('no answer has its own text for a payment', () async {
    final api = client((_) async => throw http.ClientException('down'));
    expect((await failure(api.get('me/'))).message, startsWith("Can't reach the server"));
    expect((await failure(api.post('send/', {}, true))).message,
        'The server did not answer. Check your History before you pay again.');
  });

  test('a page that is not JSON is an error, not a success', () async {
    final error = await failure(client((_) async => http.Response('<html>', 200)).get('me/'));
    expect(error.message, 'The server sent an unexpected answer.');
  });

  test('upload uses the field names of the server and no JSON header', () async {
    final api = Api(client((_) async => http.Response('{}', 201)));
    final photo = (bytes: Uint8List.fromList([137, 80, 78, 71]), name: 'front.png');
    await api.submitKyc('29805140102345', 'Ahmed Hassan', photo, (bytes: photo.bytes, name: 'back.png'));
    final request = log.single;
    expect(request.headers['content-type'], startsWith('multipart/form-data'));
    expect(request.headers.values.join(), isNot(contains('application/json')));
    final body = latin1.decode(request.bodyBytes);
    for (final name in ['national_id_number', 'full_legal_name', 'front_image', 'back_image']) {
      expect(body, contains('name="$name"'));
    }
  });
}
