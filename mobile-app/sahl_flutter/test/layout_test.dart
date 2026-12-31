import 'package:flutter_test/flutter_test.dart';
import 'package:sahl_flutter/screens/history_screen.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/screens/bills_screen.dart';
import 'package:sahl_flutter/screens/deposit_screen.dart';
import 'package:sahl_flutter/screens/friend_screen.dart';
import 'package:sahl_flutter/screens/kyc_screen.dart';
import 'package:sahl_flutter/screens/login_screen.dart';
import 'package:sahl_flutter/screens/profile_screen.dart';
import 'package:sahl_flutter/screens/recharge_screen.dart';
import 'package:sahl_flutter/screens/register_screen.dart';
import 'package:sahl_flutter/screens/send_screen.dart';
import 'package:sahl_flutter/screens/test_shop_screen.dart';
import 'package:sahl_flutter/screens/tuition_screen.dart';
import 'package:sahl_flutter/screens/withdraw_screen.dart';

import 'support/app.dart';
import 'support/fake_server.dart';

const phone = Size(360, 640);

/// An overflow is reported as a test failure, so opening a screen checks it.
Future<void> check(TestApp app) async {
  expect(app.tester.takeException(), isNull);
  final scrollable = find.byType(Scrollable);
  if (scrollable.evaluate().isNotEmpty) {
    await app.tester.drag(scrollable.first, const Offset(0, -3000), warnIfMissed: false);
    await app.settle();
    expect(app.tester.takeException(), isNull);
  }
}

Future<void> back(TestApp app) async {
  app.services.navigator.currentState!.popUntil((route) => route.isFirst);
  await app.settle();
}

Future<void> visit(TestApp app, Widget page, [Future<void> Function()? then]) async {
  await app.open(page);
  await check(app);
  if (then != null) {
    await then();
    await check(app);
  }
  await back(app);
}

void rich(FakeServer server) {
  server
    ..balance = 99999999999
    ..autoApprove = false
    ..makeCard()
    ..addRequest(1, isMine: false)
    ..addRequest(2, isMine: true)
    ..submission = FakeServer.pendingSubmission;
}

void main() {
  for (final isDark in [false, true]) {
    final theme = isDark ? 'dark' : 'light';

    appTest('logged out screens fit, $theme', (app) async {
      await check(app);
      await visit(app, const LoginScreen());
      await visit(app, const RegisterScreen());
      await app.tap(find.byTooltip('Server settings'));
      await check(app);
    }, isLoggedIn: false, isDark: isDark, size: phone, textScale: 1.3);

    appTest('tabs fit, hidden and shown, $theme', (app) async {
      for (final shown in [false, true]) {
        for (final tab in ['home', 'card', 'friends', 'history']) {
          await app.tap(find.byKey(ValueKey('tab-$tab')));
          await check(app);
        }
        if (!shown) {
          app.services.privacy.showMoney();
          await app.settle();
        }
      }
    }, setup: rich, isDark: isDark, size: phone, textScale: 1.3);

    for (final (name, setup) in <(String, Setup)>[
      ('paused', (s) {
        s
          ..walletAccess = 'withdraw_only'
          ..kycStatus = 'unverified'
          ..notifications = [notice('account_paused', 'warning', 'Your account is paused', 'upload_id',
              text: 'You can only withdraw, receive money, and use your existing card until it expires. '
                  'Other services stay locked until we approve your National ID.')];
      }),
      ('grace', (s) {
        s
          ..kycStatus = 'unverified'
          ..kycDeadline = '2027-01-06T14:00:00+02:00'
          ..notifications = [notice('kyc_upload', 'warning', 'Upload your National ID by 6 January 2027', 'upload_id',
              shortTitle: 'Upload your ID by 6 Jan 2027')];
      }),
    ]) {
      appTest('$name Home, empty Card and National ID form fit, $theme', (app) async {
        await check(app);
        app.services.privacy.showMoney();
        await app.settle();
        await check(app);
        await app.tap(find.byKey(const ValueKey('tab-card')));
        await check(app);
        await visit(app, const KycScreen(), () => app.tapText('Submit National ID'));
      }, setup: setup, isDark: isDark, size: phone, textScale: 1.3);
    }

    appTest('money screens fit, $theme', (app) async {
      app.services.privacy.showMoney();
      await app.settle();
      await visit(app, const SendScreen(phone: monaPhone), () async {
        await app.type('Amount', '999999');
        await app.tapText('Send money');
      });
      await visit(app, const DepositScreen(), () async {
        await app.type('Amount', '500');
        await app.tapText('Deposit');
        await check(app);
        await app.pin('Deposit 500.00\u00a0EGP');
      });
      await visit(app, const DepositScreen());
      await visit(app, const WithdrawScreen(), () async {
        await app.type('Cash to withdraw', '500');
        await app.tapText('Send SMS code');
        await check(app);
        for (final digit in '402370'.split('')) {
          await app.tap(find.byKey(ValueKey('key-$digit')));
        }
        await app.tapText('Withdraw cash');
      });
      await visit(app, const WithdrawScreen(), () => app.tapText('Agent'));
      await visit(app, const RechargeScreen(), () => app.type('Amount', '999999'));
      await visit(app, const TuitionScreen(), () async {
        await app.tapText('Cairo University');
        await app.type('Student ID', '20210045');
        await app.type('Amount', '500');
      });
      await visit(app, const BillsScreen(), () async {
        await app.tapText('Cairo Electricity');
        await app.tapText('Check bill');
      });
      await visit(app, const TestShopScreen());
    }, setup: rich, isDark: isDark, size: phone, textScale: 1.3);

    appTest('people, profile and receipt screens fit, $theme', (app) async {
      await visit(app, const FriendScreen(id: 2), () => app.tapText('Ask for money'));
      await visit(app, const ProfileScreen(), () => app.tapText('Change PIN'));
      await visit(app, const KycScreen());
      app.services.privacy.showMoney();
      await app.settle();
      await app.tap(find.byKey(const ValueKey('tab-history')));
      final history = find.descendant(of: find.byType(HistoryScreen), matching: find.byType(Scrollable));
      await app.tester.scrollUntilVisible(find.text('Sahl ATM'), 100, scrollable: history.first);
      await app.tap(find.text('Sahl ATM').first);
      await check(app);
    }, setup: rich, isDark: isDark, size: phone, textScale: 1.3);

    appTest('screens fit with the keyboard open, $theme', (app) async {
      app.tester.view.viewInsets = const FakeViewPadding(bottom: 280);
      await visit(app, const SendScreen());
      await visit(app, const WithdrawScreen());
      await app.tapText('Show');
      await check(app);
    }, isDark: isDark, size: phone, textScale: 1.3);
  }
}
