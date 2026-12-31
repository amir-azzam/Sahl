import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/screens/withdraw_screen.dart';

import 'support/app.dart';

Future<void> askForCode(TestApp app) async {
  await app.open(const WithdrawScreen());
  await app.type('Cash to withdraw', '500');
  await app.tapText('Send SMS code');
}

Future<void> typeCode(TestApp app, String code) async {
  for (final digit in code.split('')) {
    await app.tap(find.byKey(ValueKey('key-$digit')));
  }
}

void main() {
  appTest('amount, code and receipt', (app) async {
    await app.open(const WithdrawScreen());
    expect(find.text('Cardless ATM'), findsOneWidget);
    expect(find.textContaining('48,500.00', findRichText: true), findsOneWidget);
    await app.type('Cash to withdraw', '500');
    expect(find.text('505.00\u00a0EGP'), findsOneWidget);
    await app.tapText('Send SMS code');

    expect(find.text('Stand at a Sahl ATM.'), findsOneWidget);
    expect(find.textContaining('010 0000 0001', findRichText: true), findsOneWidget);
    expect(find.textContaining('Messages'), findsNothing);
    expect(app.server.body('simulator/atm/request-otp/'), {'phone': '01000000001', 'amount': '500.00'});

    await typeCode(app, '402370');
    await app.tapText('Withdraw cash');
    expect(app.server.body('simulator/atm/withdraw/'), {'request_id': 'request-1', 'code': '402370'});
    expect(find.text('Cash withdrawn. Take your cash and your receipt.'), findsOneWidget);
  });

  appTest('the code step survives a trip to the SMS app', (app) async {
    await askForCode(app);
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      app.tester.binding.handleAppLifecycleStateChanged(state);
    }
    await app.settle();
    expect(find.text('Stand at a Sahl ATM.'), findsOneWidget);
    await typeCode(app, '402370');
    await app.tapText('Withdraw cash');
    expect(app.server.body('simulator/atm/withdraw/')['request_id'], 'request-1');
    expect(app.server.count('POST', 'simulator/atm/request-otp/'), 1);
  });

  appTest('three wrong codes end the request', (app) async {
    await askForCode(app);
    for (final message in ['Wrong code. 2 tries left.', 'Wrong code. 1 try left.']) {
      await typeCode(app, '000000');
      await app.tapText('Withdraw cash');
      expect(find.text(message), findsOneWidget);
    }
    await typeCode(app, '000000');
    await app.tapText('Withdraw cash');
    expect(find.text('Wrong code 3 times. Ask for a new one.'), findsOneWidget);
    expect(find.text('Send SMS code'), findsOneWidget);
  });

  appTest('the time runs down and the code expires', (app) async {
    await askForCode(app);
    expect(find.textContaining('left'), findsOneWidget);
    await app.tester.pump(const Duration(seconds: 61));
    expect(find.textContaining('03:5'), findsOneWidget);
    await app.tester.pump(const Duration(minutes: 5));
    expect(find.text('Expired'), findsOneWidget);
    await typeCode(app, '402370');
    await app.tapText('Withdraw cash');
    expect(app.server.count('POST', 'simulator/atm/withdraw/'), 0);
  });

  appTest('a pasted code fills the boxes', (app) async {
    app.tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async => call.method == 'Clipboard.getData' ? {'text': '402 370'} : null);
    await askForCode(app);
    await app.tapText('Paste code');
    await app.tapText('Withdraw cash');
    expect(app.server.body('simulator/atm/withdraw/')['code'], '402370');
  });

  appTest('Change amount goes back to the amount', (app) async {
    await askForCode(app);
    await app.tapText('Change amount');
    expect(find.text('Send SMS code'), findsOneWidget);
  });

  appTest('without the ATM service there is only the agent form', (app) async {
    await app.open(const WithdrawScreen());
    expect(find.text('Sahl ATM'), findsNothing);
    expect(find.text('Send SMS code'), findsNothing);
    expect(find.textContaining('Messages'), findsNothing);
    expect(app.server.count('GET', 'simulator/atm/status/'), 0);
    await app.type('Cash to withdraw', '100');
    await app.tapText('Withdraw cash');
    await app.pin('Withdraw 100.00\u00a0EGP');
    expect(app.server.body('cash-out/'), {'amount': '100.00'});
    expect(find.text('Cash withdrawn'), findsWidgets);
  }, setup: (server) => server.simulatorsEnabled = false);

  appTest('All asks to show the balance and leaves the last piastre', (app) async {
    await app.open(const WithdrawScreen());
    await app.tapText('All');
    await app.pin('Show balance');
    expect(find.text('0.49'), findsOneWidget);
    expect(find.text('0.01 EGP stays in your wallet. You can withdraw it next, without a fee.'), findsOneWidget);
  }, setup: (server) => server
    ..simulatorsEnabled = false
    ..balance = 50);
}
