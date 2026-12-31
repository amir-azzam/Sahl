import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/screens/friend_screen.dart';
import 'package:sahl_flutter/widgets/buttons.dart';
import 'package:sahl_flutter/widgets/request_tile.dart';

import 'support/app.dart';

const asksMe = 'Mona Adel asks you for 75.00\u00a0EGP';
const iAsked = 'You asked Mona Adel for 75.00\u00a0EGP';
const payButton = 'Pay 75.75\u00a0EGP';

void main() {
  for (final (screen, open) in <(String, Future<void> Function(TestApp))>[
    ('Friends', (app) => app.tap(find.byKey(const ValueKey('tab-friends')))),
    ('the friend page', (app) => app.open(const FriendScreen(id: 2))),
  ]) {
    appTest('$screen: pay with a wrong PIN, then the right one', (app) async {
      app.services.privacy.showMoney();
      await open(app);
      await app.tapText('Pay');
      await app.pin(payButton, '0000');
      expect(find.text('Wrong PIN.'), findsOneWidget);
      await app.pin(payButton);
      expect(app.server.body('money-requests/1/pay/'), {'pin': '1234'});
      expect(app.server.count('POST', 'login/'), 0);
      expect(find.text('Money sent'), findsOneWidget);
    }, setup: (server) => server.addRequest(1, isMine: false));

    appTest('$screen: decline', (app) async {
      await open(app);
      await app.tapText('Decline');
      expect(app.server.count('POST', 'money-requests/1/decline/'), 1);
    }, setup: (server) => server.addRequest(1, isMine: false));

    appTest('$screen: cancel my own request after a question', (app) async {
      app.services.privacy.showMoney();
      await open(app);
      expect(find.text(iAsked), findsOneWidget);
      // a sent friend request on the same screen has a button with the same words
      await app.tap(find.descendant(of: find.byType(RequestTile), matching: find.text('Cancel request')));
      await app.tapText('Cancel request');
      expect(app.server.count('POST', 'money-requests/1/cancel/'), 1);
    }, setup: (server) => server.addRequest(1, isMine: true));

    appTest('$screen: a request that is not open any more', (app) async {
      await open(app);
      app.server.moneyRequests.single['status'] = 'cancelled';
      await app.tapText('Decline');
      expect(find.text('This request is not open any more.'), findsOneWidget);
      expect(find.text('Decline'), findsNothing);
    }, setup: (server) => server.addRequest(1, isMine: false));

    appTest('$screen: Pay is locked on a paused wallet, Decline stays', (app) async {
      app.services.privacy.showMoney();
      await open(app);
      expect(find.text(asksMe), findsOneWidget);
      AppButton button(String label) => app.tester.widget(find.widgetWithText(AppButton, label));
      expect(button('Pay').onPressed, isNull);
      expect(button('Decline').onPressed, isNotNull);
    }, setup: (server) {
      server
        ..walletAccess = 'withdraw_only'
        ..addRequest(1, isMine: false);
    });
  }

  appTest('add a friend by phone', (app) async {
    await app.tap(find.byKey(const ValueKey('tab-friends')));
    await app.type('Add by phone number', '01000000459');
    await app.tapText('Add friend');
    expect(app.server.body('friends/add/'), {'phone': '01000000459'});
  });

  appTest('ask a friend for money', (app) async {
    await app.open(const FriendScreen(id: 2));
    await app.tapText('Ask for money');
    await app.type('Amount', '75');
    await app.tapText('Send request');
    expect(app.server.body('money-requests/'), {'phone': '01000000112', 'amount': '75.00', 'note': ''});
  });
}
