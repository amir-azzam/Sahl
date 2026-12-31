import 'package:flutter_test/flutter_test.dart';
import 'package:sahl_flutter/screens/deposit_screen.dart';

import 'support/app.dart';

Future<void> deposit(TestApp app) async {
  await app.open(const DepositScreen());
  await app.type('Amount', '500');
  expect(find.text('Cash to deposit'), findsOneWidget);
  expect(find.text('Will be added to wallet'), findsOneWidget);
  await app.tapText('Deposit');
  await app.pin('Deposit 500.00\u00a0EGP');
}

void main() {
  appTest('201: the receipt comes at once', (app) async {
    await deposit(app);
    expect(find.text('Deposit complete'), findsOneWidget);
    expect(find.text('495.00\u00a0EGP'), findsOneWidget);
    expect(app.services.wallet.profile!.balance, 1245000 + 49500);
  });

  appTest('202: pending, then approved once, and the asking stops', (app) async {
    await deposit(app);
    expect(find.text('Deposit request sent to the bank. Waiting for approval.'), findsOneWidget);
    expect(find.text('Pending bank approval'), findsOneWidget);
    expect(app.services.wallet.profile!.balance, 1245000);

    final asked = app.server.count('GET', 'deposits/');
    await app.tester.pump(const Duration(seconds: 3));
    await app.settle();
    expect(app.server.count('GET', 'deposits/'), asked + 1);

    app.server.decideDeposit(1, isApproved: true);
    final before = app.server.count('GET', 'me/');
    await app.tester.pump(const Duration(seconds: 3));
    await app.settle();
    expect(app.server.count('GET', 'me/'), before + 1);
    expect(find.text('Deposit complete'), findsOneWidget);
    expect(find.text('495.00\u00a0EGP was added to your wallet.'), findsOneWidget);
    expect(app.services.wallet.profile!.balance, 1245000 + 49500);

    final after = app.server.count('GET', 'deposits/');
    await app.tester.pump(const Duration(seconds: 10));
    expect(app.server.count('GET', 'deposits/'), after);
  }, setup: (server) => server.autoApprove = false);

  appTest('declined says so and keeps the balance', (app) async {
    await deposit(app);
    app.server.decideDeposit(1, isApproved: false);
    await app.tester.pump(const Duration(seconds: 3));
    await app.settle();
    expect(find.text('The bank declined this deposit. Your balance did not change.'), findsOneWidget);
    expect(app.services.wallet.profile!.balance, 1245000);
  }, setup: (server) => server.autoApprove = false);

  appTest('a hidden wallet hides the waiting amount', (app) async {
    await app.open(const DepositScreen());
    expect(find.textContaining('500.00'), findsNothing);
    expect(find.text('Pending bank approval'), findsOneWidget);
  }, setup: (server) => server.deposits.add({
        'id': 1, 'amount': '500.00', 'fee': '5.00', 'net_amount': '495.00', 'status': 'pending',
        'ref_id': null, 'created_at': '2026-12-30T10:00:00Z', 'decided_at': null,
      }));
}
