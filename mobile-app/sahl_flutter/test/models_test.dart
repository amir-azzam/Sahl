import 'package:flutter_test/flutter_test.dart';
import 'package:sahl_flutter/api/models.dart';
import 'package:sahl_flutter/util/dates.dart';
import 'package:sahl_flutter/util/txn_info.dart';

const time = '2026-12-30T10:26:00+02:00';

void main() {
  test('profile with a notice and null deadline', () {
    final profile = Profile.fromJson({
      'id': 7, 'name': 'Mona Adel', 'phone': '01000000112', 'balance': '990.00', 'credit': '0.00',
      'kyc_status': 'unverified', 'kyc_deadline': null, 'kyc_paused': false, 'kyc_review_note': '',
      'wallet_access': 'withdraw_only', 'simulators_enabled': true,
      'notifications': [
        {'id': 'kyc_upload', 'level': 'warning', 'title': 'T', 'text': 'X', 'short_title': 'S',
          'short_text': 'Y', 'actions': ['upload_id']}
      ],
    });
    expect(profile.balance, 99000);
    expect(profile.kycDeadline, isNull);
    expect(profile.isLimited, isTrue);
    expect(profile.notifications.single.action, 'upload_id');
    expect(profile.notifications.single.shortTitle, 'S');
  });

  test('a deadline keeps its Cairo date', () {
    expect(cairoDate('2027-01-06T00:30:00+02:00'), '6 January 2027');
  });

  test('transaction: the receiver sees the sender', () {
    final people = {2: Person(id: 2, name: 'Mona Adel', phone: '01000000112')};
    final txn = Txn.fromJson({
      'id': 1, 'ref_id': 'ZL000001', 'kind': 'Send money', 'customer': 2, 'receiver': 1,
      'amount': '101.00', 'fee': '1.01', 'details': null, 'time': time,
    }, people, 1);
    expect(txn.isReceived, isTrue);
    expect(txn.person!.name, 'Mona Adel');
    expect(walletChange(txn), 10100);
    expect(txnInfo(txn).title, 'Mona Adel');
  });

  test('the other side of each kind', () {
    Txn txn(String kind, String details) => Txn(
        id: 1, ref: 'r', kind: kind, amount: 10000, fee: 100, details: details, time: DateTime(2026));
    expect(txnInfo(txn('Cash in', 'Sahl ATM deposit')).title, 'Sahl ATM');
    expect(txnInfo(txn('Cash in', 'Bank deposit approved')).title, 'Bank');
    expect(txnInfo(txn('Cash in', 'Cash in')).title, 'Agent');
    expect(txnInfo(txn('Cash out', 'Sahl ATM withdrawal')).title, 'Sahl ATM');
    expect(txnInfo(txn('Bill', 'Electricity bill to Cairo Power for Phone number 010')).title, 'Cairo Power');
    expect(walletChange(txn('Cash in', '')), 9900);
    expect(walletChange(txn('Cash out', '')), -10100);
    expect(walletChange(txn('Card refund', '')), 10000);
  });

  test('receipt and pending or approved deposit', () {
    final receipt = {
      'ref_id': 'ZL000002', 'kind': 'Cash in', 'amount': '500.00', 'fee': '5.00', 'details': 'Bank deposit',
      'time': time, 'balance': '495.00',
    };
    final approved = DepositResult.fromJson({...receipt, 'deposit_status': 'approved'});
    expect(approved.receipt!.amount, 50000);
    expect(approved.request, isNull);
    final pending = DepositResult.fromJson({
      'deposit_status': 'pending',
      'detail': 'Deposit request sent to the bank. Waiting for approval.',
      'request': {'id': 3, 'amount': '500.00', 'fee': '5.00', 'net_amount': '495.00', 'status': 'pending',
        'ref_id': null, 'created_at': time, 'decided_at': null},
    });
    expect(pending.receipt, isNull);
    expect(pending.request!.ref, isNull);
    expect(pending.request!.net, 49500);
  });

  test('card without an end time', () {
    final card = VirtualCard.fromJson({
      'id': 1, 'status': 'frozen', 'limit': '250.00', 'spent': '89.00', 'left': '161.00', 'last4': '1890',
      'expiry': '12/26', 'created_at': time, 'expires_at': time, 'ended_at': null, 'returned': '0.00',
      'purchases': [],
    });
    expect(card.isLive, isTrue);
    expect(card.isFrozen, isTrue);
    expect(card.endedAt, isNull);
    expect(CardSecrets.fromJson({'number': '0000', 'expiry': '12/26', 'cvv': '123'}).cvv, '123');
  });

  test('people, friends, requests and the friend page', () {
    final person = {'id': 2, 'name': 'Mona Adel', 'phone': '01000000112', 'relation': 'friend', 'since': null};
    final request = {'id': 1, 'person': person, 'is_mine': false, 'amount': '75.00', 'note': '',
      'status': 'waiting', 'time': time};
    expect(FriendLists.fromJson({'friends': [person]}).blocked, isEmpty);
    expect(MoneyRequest.fromJson(request).isWaiting, isTrue);
    final page = FriendPage.fromJson({
      'person': person,
      'transactions': [{'ref_id': 'r', 'amount': '1.00', 'time': time, 'is_received': true}],
      'requests': [request],
    });
    expect(page.payments.single.isReceived, isTrue);
    expect(page.requests.single.amount, 7500);
  });

  test('National ID status without a submission', () {
    final kyc = Kyc.fromJson({'kyc_status': 'unverified', 'kyc_deadline': null, 'kyc_paused': false,
      'kyc_review_note': '', 'wallet_access': 'withdraw_only', 'can_submit': true, 'submission': null});
    expect(kyc.submission, isNull);
    final submission = KycSubmission.fromJson({'id': 1, 'status': 'pending', 'full_legal_name': 'A',
      'national_id_last4': '2345', 'has_back': false, 'review_note': '', 'created_at': time,
      'reviewed_at': null});
    expect(submission.last4, '2345');
  });

  test('ATM request, company, place and bill', () {
    final request = AtmRequest.fromJson(
        {'request_id': 'a', 'amount': '500.00', 'fee': '5.00', 'total': '505.00', 'expires_at': time});
    expect(request.total, 50500);
    expect(Company.fromJson({'id': 1, 'name': 'n', 'category': 'c', 'id_label': null, 'uses_phone': false}).idLabel,
        'Bill number');
    expect(Institution.fromJson({'id': 1, 'name': 'n', 'kind': 'School'}).kind, 'School');
    expect(Bill.fromJson({'amount': '0.00', 'fee': '0.00'}).amount, 0);
  });
}
