// The calls the flow test makes beside the app: staff, pretend bank and pretend phone.
// Test code only. The app itself never calls these.

import 'dart:convert';

import 'package:http/http.dart' as http;

class TestApi {
  static const base = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:8000');
  static const _staffUser = String.fromEnvironment('STAFF_USER');
  static const _staffPassword = String.fromEnvironment('STAFF_PASSWORD');

  String? _staff, _customer;

  Future<dynamic> _call(String path,
      {Map<String, dynamic>? body, String? token, int? expected}) async {
    final uri = Uri.parse('$base/api/$path');
    final headers = {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Token $token',
    };
    final response = body == null
        ? await http.get(uri, headers: headers)
        : await http.post(uri, headers: headers, body: jsonEncode(body));
    if (expected != null) return response.statusCode;
    if (response.statusCode >= 300) {
      throw StateError('$path answered ${response.statusCode}: ${response.body}');
    }
    return response.body.isEmpty ? null : jsonDecode(response.body);
  }

  Future<void> staffLogin() async {
    if (_staffUser.isEmpty || _staffPassword.isEmpty) {
      throw StateError('Pass --dart-define=STAFF_USER=... and --dart-define=STAFF_PASSWORD=...');
    }
    final data = await _call('staff/login/', body: {'username': _staffUser, 'password': _staffPassword});
    _staff = data['token'] as String;
  }

  Future<void> register(String name, String phone, String pin) =>
      _call('register/', body: {'name': name, 'phone': phone, 'pin': pin});

  Future<void> customerLogin(String phone, String pin) async {
    final data = await _call('login/', body: {'phone': phone, 'pin': pin});
    _customer = data['token'] as String;
  }

  Future<String> balance() async => (await _call('me/', token: _customer))['balance'] as String;

  Future<int> sendStatus(String phone, String amount) async => await _call('send/',
      body: {'receiver_phone': phone, 'amount': amount}, token: _customer, expected: 403) as int;

  Future<void> approveId(String phone) async {
    // the newest waiting uploads are on the last page
    var data = await _call('staff/kyc/?status=pending', token: _staff);
    final lastPage = data['meta']['total_pages'] as int;
    if (lastPage > 1) data = await _call('staff/kyc/?status=pending&page=$lastPage', token: _staff);
    final mine = (data['submissions'] as List).firstWhere((s) => s['customer']['phone'] == phone);
    await _call('staff/kyc/${mine['id']}/review/', body: {'decision': 'approve'}, token: _staff);
  }

  Future<bool> autoApprove() async =>
      (await _call('simulator/bank/config/'))['auto_approve_deposits'] as bool;

  Future<void> setAutoApprove(bool isOn) =>
      _call('simulator/bank/config/', body: {'auto_approve_deposits': isOn});

  Future<void> approveDeposit() async {
    final data = await _call('deposits/', token: _customer);
    final waiting = (data['deposits'] as List).firstWhere((d) => d['status'] == 'pending');
    await _call('simulator/bank/deposits/${waiting['id']}/approve/', body: {});
  }

  /// The 6 digits of the newest text message that has a code.
  Future<String> smsCode() async {
    final data = await _call('simulator/sms/', token: _customer);
    for (final sms in data['messages'] as List) {
      final match = RegExp(r'\b\d{6}\b').firstMatch(sms['text'] as String);
      if (match != null && sms['code_expires_at'] != null) return match.group(0)!;
    }
    throw StateError('No text message with a code.');
  }

  Future<String> cardStatus() async =>
      (await _call('card/', token: _customer))['card']['status'] as String;
}
