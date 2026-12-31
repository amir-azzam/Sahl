import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/screens/test_shop_screen.dart';
import 'package:sahl_flutter/widgets/card_face.dart';

import 'support/app.dart';

Future<void> openCard(TestApp app) => app.tap(find.byKey(const ValueKey('tab-card')));

Future<void> reveal(TestApp app) async {
  await app.tapText('Show card details');
  await app.pin('Show card details');
}

const number = '0000 1234 1234 1890';

void main() {
  appTest('no card: choose a limit, confirm with the PIN, get a card', (app) async {
    await openCard(app);
    await app.tapText('200\u00a0EGP');
    await app.tapText('Create card');
    await app.pin('Create card for 202.00\u00a0EGP');
    expect(app.server.body('card/'), {'limit': '200.00', 'pin': '1234'});
    expect(find.byType(CardFace), findsOneWidget);
    expect(find.text('24 hours left'), findsOneWidget);
  });

  appTest('details need the PIN and hide after 30 seconds', (app) async {
    await openCard(app);
    expect(find.text('•••• •••• •••• 1890'), findsOneWidget);
    await reveal(app);
    expect(find.text(number), findsOneWidget);
    expect(find.text('CVV 739'), findsOneWidget);
    await app.tester.pump(const Duration(seconds: 29));
    expect(find.text(number), findsOneWidget);
    await app.tester.pump(const Duration(seconds: 2));
    expect(find.text(number), findsNothing);
    expect(find.text('CVV •••'), findsOneWidget);
  }, setup: (server) => server.makeCard());

  appTest('details hide on leaving the Card tab', (app) async {
    await openCard(app);
    await reveal(app);
    await app.tap(find.byKey(const ValueKey('tab-home')));
    await openCard(app);
    expect(find.text(number), findsNothing);
  }, setup: (server) => server.makeCard());

  appTest('the 24 parts follow the clock', (app) async {
    await openCard(app);
    expect(find.text('16 hours left'), findsOneWidget);
    expect(find.byKey(const ValueKey('now-8')), findsOneWidget);
    await app.tester.pump(const Duration(hours: 2));
    await app.tester.pump();
    expect(find.text('14 hours left'), findsOneWidget);
    expect(find.byKey(const ValueKey('now-10')), findsOneWidget);
  }, setup: (server) => server.makeCard());

  appTest('amounts are hidden, then freeze and end work', (app) async {
    await openCard(app);
    expect(find.textContaining('161.00'), findsNothing);
    await app.unlock();
    expect(find.text('161.00\u00a0EGP'), findsOneWidget);

    await app.tapText('Freeze card');
    expect(app.server.count('POST', 'card/freeze/'), 1);
    expect(find.text('Frozen'), findsOneWidget);
    await app.tap(find.byType(Switch));
    expect(app.server.count('POST', 'card/unfreeze/'), 1);

    expect(find.text('Unused balance returns to your wallet'), findsOneWidget);
    await app.tapText('End card');
    await app.tapText('End card');
    expect(app.server.count('POST', 'card/end/'), 1);
    expect(find.text('Card ended'), findsOneWidget);
  }, setup: (server) => server.makeCard());

  appTest('test shop fills in the card and buys', (app) async {
    await openCard(app);
    await app.tapText('Test shop');
    await app.tapText('Unlock card with PIN');
    await app.pin('Unlock card');
    await app.tapText('Fill in this card');
    await app.type('Shop name', 'Book shop');
    await app.type('Amount', '10');
    await app.tapText('Buy');
    expect(app.server.body('card/test-purchase/'), {
      'number': '0000123412341890',
      'expiry': '12/26',
      'cvv': '739',
      'shop': 'Book shop',
      'amount': '10.00',
    });
    expect(find.byType(TestShopScreen), findsNothing);
  }, setup: (server) => server.makeCard());

  appTest('typed card details go away when the reveal ends', (app) async {
    await app.open(const TestShopScreen());
    await app.tapText('Unlock card with PIN');
    await app.pin('Unlock card');
    await app.tapText('Fill in this card');
    expect(find.text('739'), findsOneWidget);
    await app.tester.pump(const Duration(seconds: 31));
    await app.settle();
    expect(find.text('739'), findsNothing);
    expect(find.text('0000123412341890'), findsNothing);
  }, setup: (server) => server.makeCard());
}
