// The whole customer journey on an emulator, against a real API.
//
//   flutter test integration_test/flow_test.dart -d emulator-5580 \
//     --dart-define=API_URL=http://10.0.2.2:8012 \
//     --dart-define=STAFF_USER=... --dart-define=STAFF_PASSWORD=...
//
// It registers a new customer and changes bank settings. Use a test database only.

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/main.dart' as sahl;
import 'package:sahl_flutter/screens/tabs_screen.dart';
import 'package:sahl_flutter/state/app_scope.dart';
import 'package:sahl_flutter/widgets/buttons.dart';
import 'package:sahl_flutter/widgets/notice_banner.dart';
import 'package:sahl_flutter/widgets/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_api.dart';

const pin = '2468';
const name = 'Flow Test';
const egp = '\u00a0EGP';

extension on WidgetTester {
  /// Pumps until the widget is there. Scrolls down, then up, if the screen is longer than the phone.
  Future<Finder> waitFor(Finder finder, {Duration timeout = const Duration(seconds: 30)}) async {
    final end = DateTime.now().add(timeout);
    final page = find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down);
    for (var turn = 0; finder.evaluate().isEmpty; turn++) {
      if (DateTime.now().isAfter(end)) fail('Not found: $finder');
      await pump(const Duration(milliseconds: 250));
      if (turn > 8 && finder.evaluate().isEmpty && page.evaluate().isNotEmpty) {
        await drag(page.last, Offset(0, turn % 16 < 8 ? -200 : 200), warnIfMissed: false);
      }
    }
    return finder;
  }

  Future<void> tapOn(Finder finder) async {
    await waitFor(finder);
    await ensureVisible(finder);
    await pumpAndSettle();
    await tap(finder);
    await pumpAndSettle();
  }

  /// A button, or a dialog's button while a dialog is open.
  Future<void> pressText(String text) async {
    final dialog = find.byType(AlertDialog);
    if (dialog.evaluate().isNotEmpty) return tapOn(find.descendant(of: dialog, matching: find.text(text)));
    await tapOn(find.widgetWithText(AppButton, text).last);
  }

  Future<void> type(String label, String text) async {
    final field = find.descendant(
        of: find.byWidgetPredicate((w) => w is LabeledField && w.label == label),
        matching: find.byType(TextField));
    await waitFor(field);
    await ensureVisible(field.last);
    await enterText(field.last, text);
    await pumpAndSettle();
  }

  Future<void> confirmWithPin(String button) async {
    await type('Wallet PIN', pin);
    await pressText(button);
  }

  Services get services => AppScope.read(element(find.byType(TabsScreen, skipOffstage: false)));
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('register, verify, deposit, withdraw, card, log out', (tester) async {
    await const FlutterSecureStorage().deleteAll();
    await (await SharedPreferences.getInstance()).clear();

    final api = TestApi();
    final phone = '0109${(DateTime.now().millisecondsSinceEpoch % 10000000).toString().padLeft(7, '0')}';
    await api.staffLogin();
    final wasAutoApprove = await api.autoApprove();
    addTearDown(() => api.setAutoApprove(wasAutoApprove));

    Future<void> expectBalance(String amount, int piastres) async {
      expect(await api.balance(), amount);
      await tester.services.wallet.refreshAll();
      await tester.pumpAndSettle();
      expect(tester.services.wallet.profile!.balance, piastres);
    }

    await sahl.main();
    await tester.pumpAndSettle();

    // Register. The app opens Verify Identity by itself.
    await tester.pressText('Create account');
    await tester.type('Name', name);
    await tester.type('Phone number', phone);
    await tester.type('New PIN', pin);
    await tester.type('PIN again', pin);
    await tester.pressText('Create account');
    await tester.waitFor(find.text('Use a sample ID'));
    await api.customerLogin(phone, pin);
    // someone to send to
    final friendPhone = '0108${phone.substring(4)}';
    await api.register('Flow Friend', friendPhone, pin);

    // Home says what is locked.
    tester.services.navigator.currentState!.popUntil((route) => route.isFirst);
    await tester.pumpAndSettle();
    await tester.waitFor(find.byType(NoticeBanner));
    final send = await tester.waitFor(find.byKey(const ValueKey('action-send')));
    expect(tester.widget<InkWell>(send).onTap, isNull);
    expect(await api.sendStatus(friendPhone, '10.00'), 403);

    // Send the sample ID, then staff approve it.
    await tester.tapOn(find.descendant(of: find.byType(NoticeBanner), matching: find.byType(AppButton)));
    await tester.tapOn(find.text('Use a sample ID'));
    await tester.pressText('Submit National ID');
    await tester.pressText('Back to Home');
    await api.approveId(phone);
    await tester.services.wallet.refreshAll();
    await tester.pumpAndSettle();
    expect(tester.services.wallet.profile!.isLimited, isFalse);

    // Deposit while the bank decides by hand.
    await api.setAutoApprove(false);
    Future<void> deposit() async {
      await tester.tapOn(find.byKey(const ValueKey('action-deposit')));
      await tester.type('Amount', '500');
      await tester.pressText('Deposit');
      await tester.confirmWithPin('Deposit 500.00$egp');
    }

    await deposit();
    await tester.waitFor(find.text('Pending bank approval'));
    await expectBalance('0.00', 0);
    await api.approveDeposit();
    await tester.waitFor(find.text('Deposit complete'));
    await tester.pressText('Done');
    await expectBalance('495.00', 49500);

    await api.setAutoApprove(true);
    await deposit();
    await tester.waitFor(find.text('Deposit complete'));
    await tester.pressText('Done');
    await expectBalance('990.00', 99000);

    // Withdraw at the ATM with the code from the phone.
    await tester.tapOn(find.byKey(const ValueKey('action-withdraw')));
    await tester.type('Cash to withdraw', '100');
    await tester.pressText('Send SMS code');
    await tester.waitFor(find.byKey(const ValueKey('key-0')));
    for (final digit in (await api.smsCode()).split('')) {
      await tester.tapOn(find.byKey(ValueKey('key-$digit')));
    }
    await tester.pressText('Withdraw cash');
    await tester.pressText('Done');
    await expectBalance('889.00', 88900);

    // Make a card, freeze it and end it. The fee stays paid.
    await tester.tapOn(find.byKey(const ValueKey('tab-card')));
    await tester.tapOn(find.text('200$egp'));
    await tester.pressText('Create card');
    await tester.confirmWithPin('Create card for 202.00$egp');
    await tester.waitFor(find.text('Freeze card'));
    await expectBalance('687.00', 68700);

    await tester.tapOn(find.text('Freeze card'));
    await tester.waitFor(find.byWidgetPredicate((w) => w is Switch && w.value));
    expect(await api.cardStatus(), 'frozen');

    await tester.tapOn(find.text('End card'));
    await tester.pressText('End card');
    await tester.waitFor(find.widgetWithText(AppButton, 'Create card'));
    await expectBalance('887.00', 88700);

    // Log out.
    await tester.tapOn(find.byKey(const ValueKey('tab-home')));
    await tester.tapOn(find.byTooltip('Profile').last);
    await tester.pressText('Log out');
    await tester.waitFor(find.widgetWithText(AppButton, 'Log in'));
    expect(await const FlutterSecureStorage().read(key: 'sahl-token'), isNull);
  });
}
