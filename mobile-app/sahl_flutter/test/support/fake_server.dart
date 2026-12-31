import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sahl_flutter/util/dates.dart';
import 'package:sahl_flutter/util/money.dart';

/// A 1 by 1 PNG.
final Uint8List tinyPng = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');

const myId = 1;
const monaPhone = '01000000112';

Map<String, dynamic> notice(String id, String level, String title, String action,
        {String text = 'You can only withdraw and receive money.', String? shortTitle}) =>
    {
      'id': id,
      'level': level,
      'title': title,
      'text': text,
      'short_title': shortTitle ?? title,
      'short_text': text,
      'actions': [action],
    };

typedef Json = Map<String, dynamic>;

http.Response jsonError(int status, String detail) =>
    http.Response(jsonEncode({'detail': detail}), status);

/// A small stand-in for the Django API, with the same paths and answer shapes.
class FakeServer {
  String kycStatus = 'approved';
  String walletAccess = 'full';
  bool kycPaused = false;
  String kycNote = '';
  String? kycDeadline;
  List<Json> notifications = [];
  bool simulatorsEnabled = true;
  bool autoApprove = true;
  int balance = 1245000;
  Json? card;
  Json? submission;

  final List<http.Request> log = [];
  final Map<String, http.Response Function(http.Request)> overrides = {};
  final Map<String, Completer<void>> _holds = {};

  /// Keeps the answer of the next request to [path] back. Its content is fixed
  /// when the request arrives, so a late answer is also an old one.
  Completer<void> hold(String path) => _holds[path] = Completer<void>();
  final List<Json> deposits = [];
  final List<Json> transactions = [];
  final List<Json> moneyRequests = [];
  final Map<String, List<Json>> friends = {
    'friends': [_person(2, 'Mona Adel', monaPhone, 'friend')],
    'received': [_person(3, 'Omar Khaled', '01000000237', 'received')],
    'sent': [_person(4, 'La•••• Ho••••', '01000000348', 'sent')],
    'blocked': [_person(6, 'Ka•••• Fa••••', '01000000566', 'blocked')],
  };

  int _wrongCodes = 0;
  int _codes = 0;
  static const code = '402370';

  FakeServer() {
    _record('Cash in', 100000, 1000, 'Sahl ATM deposit');
    _record('Send money', 10000, 100, 'To Mona Adel ($monaPhone)', receiver: 2);
    _record('Cash out', 50000, 500, 'Sahl ATM withdrawal');
  }

  static Json _person(int id, String name, String phone, String relation) =>
      {'id': id, 'name': name, 'phone': phone, 'relation': relation};

  void addRequest(int id, {required bool isMine, String status = 'waiting'}) => moneyRequests.add({
        'id': id,
        'person': _person(2, 'Mona Adel', monaPhone, 'friend'),
        'is_mine': isMine,
        'amount': '75.00',
        'note': 'Lunch',
        'status': status,
        'time': _time(),
      });

  void makeCard({Duration left = const Duration(hours: 16), String status = 'active'}) {
    card = {
      'id': 5,
      'status': status,
      'limit': '250.00',
      'spent': '89.00',
      'left': '161.00',
      'last4': '1890',
      'expiry': '12/26',
      'created_at': _time(),
      'expires_at': now().add(left).toUtc().toIso8601String(),
      'ended_at': null,
      'returned': '0.00',
      'purchases': [
        {'id': 1, 'shop': 'Online book shop', 'amount': '89.00', 'time': _time()}
      ],
    };
  }

  int count(String method, String path) =>
      log.where((r) => r.method == method && _path(r) == path).length;

  Json body(String path) =>
      jsonDecode(log.lastWhere((r) => r.method == 'POST' && _path(r) == path).body) as Json;

  String _path(http.Request r) => r.url.path.replaceFirst('/api/', '');

  String _time() => now().toUtc().toIso8601String();

  Json _record(String kind, int amount, int fee, String details, {int? receiver}) {
    final row = {
      'id': transactions.length + 1,
      'ref_id': 'ZL${(302800 + transactions.length + 1)}',
      'kind': kind,
      'customer': myId,
      'receiver': receiver,
      'amount': piastresToApi(amount),
      'fee': piastresToApi(fee),
      'details': details,
      'time': _time(),
    };
    transactions.insert(0, row);
    return row;
  }

  Json get profile => {
        'id': myId,
        'name': 'Ahmed Hassan',
        'phone': '01000000001',
        'balance': piastresToApi(balance),
        'credit': '70.00',
        'kyc_status': kycStatus,
        'kyc_deadline': kycDeadline,
        'kyc_paused': kycPaused,
        'kyc_review_note': kycNote,
        'wallet_access': walletAccess,
        'simulators_enabled': simulatorsEnabled,
        'notifications': notifications,
      };

  Json _receipt(Json row) => {...row, 'balance': piastresToApi(balance)};

  Json _pay(String kind, int amount, String details, {int? receiver}) {
    final fee = feeOf(amount);
    balance -= amount + fee;
    return _receipt(_record(kind, amount, fee, details, receiver: receiver));
  }

  void decideDeposit(int id, {required bool isApproved}) {
    final deposit = deposits.firstWhere((d) => d['id'] == id);
    deposit['status'] = isApproved ? 'approved' : 'declined';
    deposit['decided_at'] = _time();
    if (isApproved) {
      balance += toPiastres(deposit['net_amount'] as String);
      deposit['ref_id'] = _record('Cash in', toPiastres(deposit['amount'] as String),
          toPiastres(deposit['fee'] as String), 'Bank deposit approved')['ref_id'];
    }
  }

  http.Response _json(Object data, [int status = 200]) => http.Response.bytes(
      utf8.encode(jsonEncode(data)), status, headers: {'content-type': 'application/json'});

  http.Response _no(String detail, [int status = 400]) => _json({'detail': detail}, status);

  http.Client get client => MockClient((request) async {
        log.add(request);
        final path = _path(request);
        final held = _holds.remove(path);
        final response = overrides[path]?.call(request) ?? _answer(request, path);
        if (held != null) await held.future;
        return response;
      });

  http.Response _answer(http.Request request, String path) {
    final isPost = request.method == 'POST';
    final data = isPost && request.headers['Content-Type']?.startsWith('application/json') == true &&
            request.body.isNotEmpty
        ? jsonDecode(request.body) as Json
        : <String, dynamic>{};
    int amount() => toPiastres(data['amount'] as String);
    const locked = 'This service is locked until we approve your National ID.';
    final isLimited = walletAccess != 'full';

    switch (path) {
      case 'login/':
        return data['pin'] == '1234' ? _json({'token': 't', 'customer': profile}) : _no('Wrong PIN.');
      case 'register/':
        return _json(profile, 201);
      case 'logout/' || 'me/pin/' || 'me/delete/':
        return _json({'detail': 'Done.'});
      case 'me/':
        return _json(profile);
      case 'transactions/':
        return _json({
          'transactions': transactions,
          'customers': [
            {'id': 2, 'name': 'Mona Adel', 'phone': monaPhone}
          ],
          'meta': {'page': 1, 'total_pages': 1, 'total_results': transactions.length},
        });
      case 'deposits/':
        return _json({'deposits': deposits});
      case 'cash-in/':
        if (isLimited) return _no(locked, 403);
        final fee = feeOf(amount());
        final deposit = {
          'id': deposits.length + 1,
          'amount': piastresToApi(amount()),
          'fee': piastresToApi(fee),
          'net_amount': piastresToApi(amount() - fee),
          'status': 'pending',
          'ref_id': null,
          'created_at': _time(),
          'decided_at': null,
        };
        deposits.insert(0, deposit);
        if (!autoApprove) {
          return _json({
            'deposit_status': 'pending',
            'request': deposit,
            'detail': 'Deposit request sent to the bank. Waiting for approval.',
          }, 202);
        }
        decideDeposit(deposit['id'] as int, isApproved: true);
        return _json({..._receipt(transactions.first), 'deposit_status': 'approved'}, 201);
      case 'cash-out/':
        return _json(_pay('Cash out', amount(), 'Cash out'), 201);
      case 'send/':
        return isLimited ? _no(locked, 403) : _json(_pay('Send money', amount(), 'To Mona Adel', receiver: 2), 201);
      case 'recharge/':
        return _json(_pay('Mobile recharge', amount(), 'Recharge gives credit'), 201);
      case 'tuition/':
        return _json(_pay('Tuition', amount(), 'College fees to Cairo University for student ID 1'), 201);
      case 'companies/':
        return _json({
          'companies': [
            {'id': 1, 'name': 'Cairo Electricity', 'category': 'Electricity', 'id_label': 'Phone number', 'uses_phone': true},
            {'id': 2, 'name': 'Nile Internet', 'category': 'Internet', 'id_label': 'Landline number', 'uses_phone': false},
          ]
        });
      case 'institutions/':
        return _json({
          'institutions': [
            {'id': 1, 'name': 'Cairo University', 'kind': 'College'},
            {'id': 2, 'name': 'Nile School', 'kind': 'School'},
          ]
        });
      case 'check-bill/':
        return _json({'company': 'Cairo Electricity', 'bill_id': '1', 'amount': '385.00', 'fee': '3.85', 'message': 'Bill found'});
      case 'pay-bill/':
        return _json(_pay('Bill', 38500, 'Electricity bill to Cairo Electricity for Phone number 01000000001'), 201);
      case 'people/lookup/':
        if (data['phone'] == monaPhone) return _json(_person(2, 'Mona Adel', monaPhone, 'friend'));
        if (data['phone'] == '01000000459') return _json(_person(5, 'Sa•••• Ma••••', '01000000459', 'none'));
        return _no('No account with this phone number.');
      case 'friends/':
        return _json(friends);
      case 'friends/add/':
        return _json(_person(5, 'Sa•••• Ma••••', '01000000459', 'sent'));
      case 'money-requests/':
        if (!isPost) return _json({'requests': moneyRequests});
        addRequest(90, isMine: true);
        return _json(moneyRequests.last, 201);
      case 'card/':
        if (!isPost) return _json({'card': card});
        if (data['pin'] != '1234') return _no('Wrong PIN.');
        final limit = toPiastres(data['limit'] as String);
        makeCard(left: const Duration(hours: 24));
        card!.addAll({'limit': piastresToApi(limit), 'spent': '0.00', 'left': piastresToApi(limit), 'purchases': []});
        final receipt = _pay('24-hour card', limit, '24-hour card ending 1890');
        return _json({'card': card, 'receipt': receipt}, 201);
      case 'card/reveal/':
        return data['pin'] == '1234'
            ? _json({'number': '0000123412341890', 'expiry': '12/26', 'cvv': '739', 'expires_at': card!['expires_at']})
            : _no('Wrong PIN.');
      case 'card/freeze/' || 'card/unfreeze/':
        card!['status'] = path == 'card/freeze/' ? 'frozen' : 'active';
        return _json({'card': card});
      case 'card/end/':
        card!.addAll({'status': 'ended', 'returned': card!['left'], 'ended_at': _time()});
        return _json({'card': card});
      case 'card/test-purchase/':
        card!['spent'] = piastresToApi(toPiastres(card!['spent'] as String) + amount());
        card!['left'] = piastresToApi(toPiastres(card!['left'] as String) - amount());
        return _json({'card': card}, 201);
      case 'kyc/':
        return _json({
          'kyc_status': kycStatus,
          'kyc_deadline': kycDeadline,
          'kyc_paused': kycPaused,
          'kyc_review_note': kycNote,
          'wallet_access': walletAccess,
          'can_submit': kycStatus != 'pending' && !(kycStatus == 'approved' && !kycPaused),
          'submission': submission,
        });
      case 'kyc/submissions/':
        kycStatus = 'pending';
        submission = pendingSubmission;
        return _json(submission!, 201);
      case 'simulator/atm/status/':
        return _json({'name': 'Sahl ATM Pool', 'available_cash': '48500.00'});
      case 'simulator/atm/request-otp/':
        _codes++;
        _wrongCodes = 0;
        return _json({
          'request_id': 'request-$_codes',
          'amount': piastresToApi(amount()),
          'fee': piastresToApi(feeOf(amount())),
          'total': piastresToApi(amount() + feeOf(amount())),
          'expires_at': now().add(const Duration(minutes: 5)).toUtc().toIso8601String(),
        }, 201);
      case 'simulator/atm/withdraw/':
        if (data['code'] != code) {
          _wrongCodes++;
          if (_wrongCodes == 3) return _no('Wrong code 3 times. Ask for a new one.');
          return _no('Wrong code. ${3 - _wrongCodes} ${_wrongCodes == 2 ? 'try' : 'tries'} left.');
        }
        balance -= 50500;
        final row = _record('Cash out', 50000, 500, 'Sahl ATM withdrawal');
        return _json({...row, 'total': '505.00', 'wallet_change': '-505.00'}, 201);
    }
    final parts = path.split('/');
    if (path.startsWith('kyc/submissions/')) {
      return http.Response.bytes(tinyPng, 200, headers: {'content-type': 'image/png'});
    }
    if (parts.first == 'friends' && !isPost) {
      return _json({
        'person': {..._person(2, 'Mona Adel', monaPhone, 'friend'), 'since': _time()},
        'transactions': [
          {'ref_id': 'ZL1', 'kind': 'Send money', 'amount': '101.00', 'fee': '1.01', 'details': '', 'time': _time(), 'is_received': true}
        ],
        'requests': moneyRequests,
      });
    }
    if (parts.first == 'friends') return _json({'detail': 'Done.'});
    if (parts.first == 'money-requests') {
      final row = moneyRequests.firstWhere((r) => r['id'] == int.parse(parts[1]));
      if (row['status'] != 'waiting') return _no('This request is not open any more.');
      if (parts[2] == 'pay') {
        if (data['pin'] != '1234') return _no('Wrong PIN.');
        row['status'] = 'paid';
        return _json(_pay('Send money', 7500, 'To Mona Adel', receiver: 2), 201);
      }
      row['status'] = parts[2] == 'decline' ? 'declined' : 'cancelled';
      return _json({'detail': 'Done.'});
    }
    return _no('Not found.', 404);
  }

  static const pendingSubmission = <String, dynamic>{
    'id': 7,
    'status': 'pending',
    'full_legal_name': 'Ahmed Hassan',
    'national_id_last4': '2345',
    'has_back': true,
    'review_note': '',
    'created_at': '2026-12-30T10:00:00Z',
    'reviewed_at': null,
  };
}
