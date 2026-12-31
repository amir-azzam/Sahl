import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:sahl_flutter/api/api_client.dart';
import 'package:sahl_flutter/screens/bills_screen.dart';
import 'package:sahl_flutter/screens/deposit_screen.dart';
import 'package:sahl_flutter/screens/kyc_screen.dart';
import 'package:sahl_flutter/screens/send_screen.dart';
import 'package:sahl_flutter/screens/test_shop_screen.dart';
import 'package:sahl_flutter/screens/withdraw_screen.dart';
import 'package:sahl_flutter/state/payment_lock.dart';
import 'package:sahl_flutter/widgets/buttons.dart';
import 'package:sahl_flutter/widgets/receipt.dart';
import 'package:sahl_flutter/widgets/sheets.dart';
import 'package:sahl_flutter/widgets/ui.dart';

import 'support/app.dart';
import 'support/fake_server.dart';

/// While an answer is held a spinner keeps turning, so pumpAndSettle never ends.
extension on TestApp {
  Future<void> pumpFrames() async {
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> tapAndPump(Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pump();
    await tester.tap(finder);
    await pumpFrames();
  }

  Future<void> background() async {
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await pumpFrames();
  }

  String fieldText(String label) => tester
      .widget<TextField>(find.descendant(
          of: find.byWidgetPredicate((w) => w is LabeledField && w.label == label),
          matching: find.byType(TextField)))
      .controller!
      .text;
}

Finder button(String label) => find.widgetWithText(AppButton, label);

const egp = '\u00a0EGP';

Map<String, dynamic> pendingDeposit(int id, [String amount = '500.00', String net = '495.00']) => {
      'id': id,
      'amount': amount,
      'fee': '5.00',
      'net_amount': net,
      'status': 'pending',
      'ref_id': null,
      'created_at': '2026-12-30T10:00:00Z',
      'decided_at': null,
    };

void main() {
  group('bill lookup', () {
    Future<void> openLandline(TestApp app) async {
      await app.open(const BillsScreen());
      await app.tapText('Nile Internet');
      await app.type('Landline number', '111');
    }

    appTest('an answer for another bill number is dropped', (app) async {
      await openLandline(app);
      final held = app.server.hold('check-bill/');
      await app.tapAndPump(button('Check bill'));
      await app.tester.enterText(find.byType(TextField), '222');
      await app.tester.pump();
      held.complete();
      await app.settle();
      expect(button('Pay bill'), findsNothing);
      expect(find.textContaining('385.00'), findsNothing);
      expect(button('Check bill'), findsOneWidget);
    });

    appTest('an answer for another company is dropped', (app) async {
      await openLandline(app);
      final held = app.server.hold('check-bill/');
      await app.tapAndPump(button('Check bill'));
      await app.tapAndPump(find.text('Change'));
      await app.tapAndPump(find.text('Cairo Electricity'));
      held.complete();
      await app.settle();
      expect(button('Pay bill'), findsNothing);
      expect(find.textContaining('385.00'), findsNothing);
    });

    appTest('a new number or company clears the amount', (app) async {
      await openLandline(app);
      await app.tapText('Check bill');
      expect(button('Pay bill'), findsOneWidget);
      await app.type('Landline number', '222');
      expect(button('Pay bill'), findsNothing);
      expect(find.textContaining('385.00'), findsNothing);
      await app.tapText('Check bill');
      await app.tapText('Change');
      await app.tapText('Cairo Electricity');
      expect(button('Pay bill'), findsNothing);
    });
  });

  group('one payment at a time', () {
    test('the lock refuses a second submission until the first ends', () async {
      final lock = PaymentLock();
      final first = Completer<void>();
      var sent = 0;
      Future<void> pay() => lock.run(() {
            sent++;
            return first.future;
          });
      final running = pay();
      await expectLater(pay(), throwsA(isA<ApiException>()));
      expect(sent, 1);
      first.complete();
      await running;
      expect(lock.value, isFalse);
    });

    Future<void> openSend(TestApp app) async {
      await app.open(const SendScreen(phone: monaPhone));
      await app.settle();
      await app.type('Amount', '10');
      await app.tapText('Send money');
    }

    appTest('the PIN sheet stays while the payment is being sent', (app) async {
      await openSend(app);
      await app.type('Wallet PIN', '1234');
      final held = app.server.hold('send/');
      await app.tapAndPump(button('Send 10.00$egp'));
      expect(app.server.count('POST', 'send/'), 1);

      await app.tester.tapAt(const Offset(200, 10));
      await app.pumpFrames();
      await app.tester.binding.handlePopRoute();
      await app.pumpFrames();
      await app.tester.drag(find.text('Confirm transfer'), const Offset(0, 600), warnIfMissed: false);
      await app.pumpFrames();
      expect(find.text('Confirm transfer'), findsOneWidget);
      final close = app.tester.widgetList<IconButton>(find.byType(IconButton)).where((b) => b.tooltip == 'Close');
      expect(close.single.onPressed, isNull);

      held.complete();
      await app.settle();
      expect(find.text('Money sent'), findsOneWidget);
      expect(app.server.count('POST', 'send/'), 1);
    });

    appTest('a sheet that was forced shut cannot start the payment again', (app) async {
      await openSend(app);
      await app.type('Wallet PIN', '1234');
      final held = app.server.hold('send/');
      await app.tapAndPump(button('Send 10.00$egp'));
      app.services.navigator.currentState!.pop();
      await app.pumpFrames();
      expect(find.text('Confirm transfer'), findsNothing);

      await app.tapAndPump(button('Send money'));
      expect(find.text('Confirm transfer'), findsNothing);
      expect(find.text(paymentBusyText), findsOneWidget);
      expect(app.server.count('POST', 'send/'), 1);

      held.complete();
      await app.settle();
      expect(app.services.payments.value, isFalse);
    });

    appTest('two quick calls open one PIN sheet', (app) async {
      final context = app.services.navigator.currentContext!;
      var calls = 0;
      askPin(context, title: 'First', button: 'Pay', onPin: (_) async => calls++);
      askPin(context, title: 'Second', button: 'Pay', onPin: (_) async => calls++);
      await app.settle();
      expect(find.text('First'), findsOneWidget);
      expect(find.text('Second'), findsNothing);
      expect(calls, 0);
    });
  });

  group('card details', () {
    Future<void> typeCard(TestApp app) async {
      await app.type('Card number', '0000123412341890');
      await app.type('Expiry date', '1226');
      await app.type('CVV', '739');
    }

    appTest('typed details are cleared after 30 seconds', (app) async {
      await app.open(const TestShopScreen());
      await typeCard(app);
      await app.tester.pump(const Duration(seconds: 29));
      expect(app.fieldText('CVV'), '739');
      await app.tester.pump(const Duration(seconds: 2));
      expect(app.fieldText('Card number'), isEmpty);
      expect(app.fieldText('CVV'), isEmpty);
    }, setup: (server) => server.makeCard());

    appTest('an expiry date typed alone is cleared after 30 seconds', (app) async {
      await app.open(const TestShopScreen());
      await app.type('Expiry date', '1226');
      await app.tester.pump(const Duration(seconds: 29));
      expect(app.fieldText('Expiry date'), '12/26');
      await app.tester.pump(const Duration(seconds: 2));
      expect(app.fieldText('Expiry date'), isEmpty);
    }, setup: (server) => server.makeCard());

    for (final state in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
      appTest('typed details are cleared when the app goes ${state.name}', (app) async {
        await app.open(const TestShopScreen());
        await typeCard(app);
        // the binding only allows neighbouring states
        const away = [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused];
        final steps = away.sublist(0, away.indexOf(state) + 1);
        for (final step in steps) {
          app.tester.binding.handleAppLifecycleStateChanged(step);
        }
        expect(app.fieldText('Card number'), isEmpty);
        expect(app.fieldText('CVV'), isEmpty);
        for (final step in [...steps.reversed.skip(1), AppLifecycleState.resumed]) {
          app.tester.binding.handleAppLifecycleStateChanged(step);
        }
      }, setup: (server) => server.makeCard());
    }

    for (final (name, leave) in <(String, Future<void> Function(TestApp))>[
      ('the app left the screen', (app) => app.background()),
      ('the customer logged out', (app) async {
        await app.services.session.end();
        await app.pumpFrames();
      }),
    ]) {
      appTest('a late reveal is dropped after $name', (app) async {
        await app.tap(find.byKey(const ValueKey('tab-card')));
        await app.tapText('Show card details');
        await app.type('Wallet PIN', '1234');
        final held = app.server.hold('card/reveal/');
        await app.tapAndPump(button('Show card details').last);
        await leave(app);
        held.complete();
        await app.settle();
        expect(app.services.privacy.secrets, isNull);
        expect(find.text('CVV 739'), findsNothing);
      }, setup: (server) => server.makeCard());
    }
  });

  group('hidden amounts', () {
    appTest('an open transaction receipt is masked after the background', (app) async {
      await app.unlock();
      await app.tap(find.text('Sahl ATM').first); // the newest, a withdrawal of 500
      expect(find.text('500.00$egp'), findsOneWidget);
      expect(find.text('−505.00$egp'), findsWidgets);
      await app.background();
      await app.settle();
      expect(find.text('Reference'), findsOneWidget);
      expect(find.textContaining('500.00'), findsNothing);
      expect(find.textContaining('505.00'), findsNothing);
      expect(find.text('••••••$egp'), findsWidgets);
    });

    appTest('a money request is masked while money is hidden', (app) async {
      await app.unlock();
      expect(find.text('Mona Adel asks you for 75.00$egp'), findsOneWidget);
      await app.background();
      await app.settle();
      expect(find.textContaining('75.00'), findsNothing);
      expect(find.text('Mona Adel asks you for ••••••$egp'), findsOneWidget);
      await app.tapText('Mona Adel asks you for ••••••$egp');
      await app.pin('Show balance');
      expect(find.text('Mona Adel asks you for 75.00$egp'), findsOneWidget);
    }, setup: (server) => server.addRequest(1, isMine: false));

    appTest('Pay on a hidden request shows no amount before the PIN', (app) async {
      void expectNoAmount() {
        expect(find.textContaining('75.00'), findsNothing); // the amount
        expect(find.textContaining('0.75'), findsNothing); // the fee
        expect(find.textContaining('75.75'), findsNothing); // the total
      }

      expectNoAmount();
      await app.tapText('Pay');
      expect(find.text('Wallet PIN'), findsOneWidget);
      expectNoAmount();

      await app.pin('Show balance');
      expect(find.text('Pay Mona Adel'), findsOneWidget);
      expect(button('Pay 75.75$egp'), findsOneWidget);

      // the open sheet hides them again, and it can still pay
      await app.background();
      await app.settle();
      expect(find.text('Pay Mona Adel'), findsOneWidget);
      expectNoAmount();
      await app.pin('Pay');
      expect(app.server.count('POST', 'money-requests/1/pay/'), 1);
      expect(find.text('Money sent'), findsOneWidget);
    }, setup: (server) => server.addRequest(1, isMine: false));

    appTest('a completed receipt is masked after the background', (app) async {
      await app.open(const SendScreen(phone: monaPhone));
      await app.type('Amount', '10');
      await app.tapText('Send money');
      await app.pin('Send 10.00$egp');
      // right after paying the amounts show, also while the balance is hidden
      expect(app.services.privacy.isHidden, isTrue);
      expect(find.text('10.00$egp'), findsOneWidget);
      expect(find.text('10.10$egp'), findsOneWidget);

      await app.background();
      await app.settle();
      expect(find.text('Reference'), findsOneWidget);
      expect(find.textContaining('10.00'), findsNothing);
      expect(find.textContaining('0.10'), findsNothing);
      expect(find.text('••••••$egp'), findsNWidgets(3));

      await app.tapText('Show amounts');
      await app.pin('Show balance');
      expect(find.text('10.10$egp'), findsOneWidget);
      expect(find.text('Show amounts'), findsNothing);
    });
  });

  group('deposit polling', () {
    void waiting(FakeServer server) => server.deposits.add(pendingDeposit(1));

    appTest('a decision is seen when a new request takes its place', (app) async {
      final asked = app.server.count('GET', 'me/');
      app.server.decideDeposit(1, isApproved: true);
      app.server.deposits.insert(0, pendingDeposit(2, '100.00', '99.00'));
      await app.tester.pump(const Duration(seconds: 3));
      await app.settle();
      expect(app.server.count('GET', 'me/'), asked + 1);
      expect(find.text('495.00$egp was added to your wallet.'), findsOneWidget);
      expect(app.services.wallet.pendingDeposits.map((d) => d.id), [2]);
    }, setup: waiting);

    appTest('an answer older than the last full refresh is dropped', (app) async {
      final held = app.server.hold('deposits/');
      await app.tester.pump(const Duration(seconds: 3));
      app.server.decideDeposit(1, isApproved: true);
      await app.services.wallet.refreshAll();
      expect(app.services.wallet.pendingDeposits, isEmpty);
      held.complete();
      await app.settle();
      expect(app.services.wallet.pendingDeposits, isEmpty);
      expect(app.services.wallet.deposits.single.status, 'approved');
    }, setup: waiting);
  });

  appTest('leaving Withdraw while the cash is on its way is safe', (app) async {
    await app.open(const WithdrawScreen());
    await app.type('Cash to withdraw', '500');
    await app.tapText('Send SMS code');
    for (final digit in '402370'.split('')) {
      await app.tap(find.byKey(ValueKey('key-$digit')));
    }
    final held = app.server.hold('simulator/atm/withdraw/');
    await app.tapAndPump(button('Withdraw cash'));
    app.services.navigator.currentState!.pop();
    await app.settle();
    held.complete();
    await app.settle();
    expect(app.tester.takeException(), isNull);
    expect(app.services.payments.value, isFalse);
  });

  group('deposit words', () {
    Future<void> openPending(TestApp app) async {
      app.services.privacy.showMoney();
      await app.settle();
      await app.tap(find.byKey(const ValueKey('pending-1')));
    }

    void waiting(FakeServer server) => server.deposits.add(pendingDeposit(1));

    Future<void> decide(TestApp app, bool isApproved) async {
      app.server.decideDeposit(1, isApproved: isApproved);
      await app.tester.pump(const Duration(seconds: 3));
      await app.settle();
    }

    appTest('a waiting deposit has no paper receipt', (app) async {
      await openPending(app);
      expect(find.text('Cash to deposit'), findsOneWidget);
      expect(find.text('Will be added to wallet'), findsOneWidget);
      expect(find.byType(PaperReceipt), findsNothing);
    }, setup: waiting);

    appTest('a declined deposit is not added and has no paper receipt', (app) async {
      await openPending(app);
      await decide(app, false);
      expect(find.text('Deposit declined'), findsOneWidget);
      expect(find.text('Not added'), findsOneWidget);
      expect(find.text('Will be added to wallet'), findsNothing);
      expect(find.text('Cash you insert'), findsNothing);
      expect(find.byType(PaperReceipt), findsNothing);
    }, setup: waiting);

    appTest('an approved deposit gets a receipt for cash deposited', (app) async {
      await openPending(app);
      await decide(app, true);
      expect(find.byType(PaperReceipt), findsOneWidget);
      expect(find.text('Cash deposited'), findsOneWidget);
      expect(find.text('Cash you insert'), findsNothing);
      expect(find.text('495.00$egp'), findsOneWidget);
    }, setup: waiting);
  });

  group('National ID', () {
    const note = 'Your National ID was rejected. The photo is blurred.';
    const locked = 'You can only withdraw and receive money. Other services stay locked until we approve '
        'your National ID.';

    void rejected(FakeServer server) => server
      ..kycStatus = 'rejected'
      ..kycNote = 'The photo is blurred.'
      ..walletAccess = 'withdraw_only';

    appTest('a paused account still reads why the ID was rejected', (app) async {
      await app.open(const KycScreen());
      expect(find.text(note), findsOneWidget);
      expect(find.text(locked), findsOneWidget);
      expect(app.tester.getTopLeft(find.text(note)).dy, lessThan(app.tester.getTopLeft(find.text(locked)).dy));
      expect(button('Submit National ID'), findsOneWidget);
    }, setup: (server) {
      rejected(server);
      server.kycPaused = true;
    });

    appTest('a rejected ID without a new upload is never called approved', (app) async {
      app.server.overrides['kyc/'] = (_) => http.Response(jsonEncode({
            'kyc_status': 'rejected',
            'kyc_paused': true,
            'kyc_review_note': 'The photo is blurred.',
            'wallet_access': 'withdraw_only',
            'can_submit': false,
          }), 200);
      await app.open(const KycScreen());
      expect(find.text(note), findsOneWidget);
      expect(find.text('Your National ID is approved.'), findsNothing);
    }, setup: rejected);

    appTest('an approved customer paused by staff can upload again', (app) async {
      await app.open(const KycScreen());
      expect(button('Submit National ID'), findsOneWidget);
      expect(find.text(locked), findsOneWidget);
    }, setup: (server) => server
      ..kycPaused = true
      ..walletAccess = 'withdraw_only');
  });

  group('a paused wallet', () {
    void paused(FakeServer server) => server
      ..walletAccess = 'withdraw_only'
      ..kycStatus = 'unverified';

    appTest('cannot start a new card', (app) async {
      expect(find.byKey(const ValueKey('card-locked')), findsOneWidget);
      await app.tap(find.byKey(const ValueKey('tab-card')));
      expect(find.text('Card locked'), findsOneWidget);
      expect(button('Create card'), findsNothing);
      expect(find.text('Custom limit'), findsNothing);
    }, setup: paused);

    appTest('keeps its live card', (app) async {
      expect(find.byKey(const ValueKey('card-locked')), findsNothing);
      await app.tap(find.byKey(const ValueKey('tab-card')));
      expect(button('Show card details'), findsOneWidget);
    }, setup: (server) {
      paused(server);
      server.makeCard();
    });

    appTest('opens a waiting deposit from Recent activity', (app) async {
      final row = find.byKey(const ValueKey('pending-1'));
      expect(app.tester.getTopLeft(row).dy, greaterThan(app.tester.getTopLeft(find.text('Recent activity')).dy));
      expect(app.tester.getTopLeft(row).dy, lessThan(app.tester.getTopLeft(find.text('Today')).dy));
      await app.tap(row);
      expect(find.byType(PendingDepositScreen), findsOneWidget);
      expect(find.byType(DepositScreen), findsNothing);
      expect(find.text('Deposit request sent'), findsOneWidget);
      expect(find.textContaining('495.00'), findsNothing);
    }, setup: (server) {
      paused(server);
      server.deposits.add(pendingDeposit(1));
    });
  });

  group('layout', () {
    appTest('fee values end on the right margin and labels stay on one line at 360', (app) async {
      await app.open(const DepositScreen());
      await app.type('Amount', '500');
      for (final (label, value) in [
        ('Cash to deposit', '500.00$egp'),
        ('Fee (1%)', '5.00$egp'),
        ('Will be added to wallet', '495.00$egp'),
      ]) {
        final row = find.ancestor(of: find.text(label), matching: find.byType(DetailRow));
        expect(app.tester.getTopRight(find.descendant(of: row, matching: find.text(value))).dx, 340,
            reason: label);
        expect(app.tester.getSize(find.text(label)).height, 20, reason: '$label wraps');
      }
    }, size: const Size(360, 800));

    for (final (width, textScale) in const [(360.0, 1.0), (360.0, 1.3), (412.0, 1.0)]) {
      appTest('Home keeps the page margins at $width, text $textScale', (app) async {
        final circles = [
          for (final icon in ['send', 'receive', 'deposit', 'withdraw'])
            find.descendant(of: find.byKey(ValueKey('action-$icon')), matching: find.byType(Container)),
        ];
        expect(app.tester.getTopLeft(circles.first).dx, 20);
        expect(app.tester.getTopRight(circles.last).dx, closeTo(width - 20, 0.01));
        expect(app.tester.getTopLeft(find.byKey(const ValueKey('service-bills'))).dx, 20);
        expect(app.tester.getTopRight(find.byKey(const ValueKey('service-phone'))).dx, closeTo(width - 20, 0.01));
        expect(app.tester.getTopRight(find.byType(Avatar).first).dx, closeTo(width - 20, 0.01));
        await app.tester.ensureVisible(find.text('View all'));
        await app.settle();
        expect(app.tester.getTopRight(find.text('View all')).dx, closeTo(width - 20, 0.01));
        expect(app.tester.getTopRight(find.text('Withdraw')).dx, lessThanOrEqualTo(width - 20 + 0.01));
        expect(app.tester.getTopLeft(find.text('Withdraw')).dx,
            greaterThan(app.tester.getTopRight(find.text('Deposit')).dx));
        await app.tap(find.byKey(const ValueKey('tab-friends')));
        expect(app.tester.getTopLeft(find.text('My number')).dx, 20);
      }, size: Size(width, 800), textScale: textScale);
    }

    appTest('the balance has a gap before EGP', (app) async {
      await app.unlock();
      final text = app.tester.widget<Text>(find.byKey(const ValueKey('balance'))).textSpan! as TextSpan;
      expect(text.toPlainText(), '12,450.00$egp');
      final space = text.children![1] as TextSpan;
      expect(space.style!.fontSize, greaterThanOrEqualTo(30));
    });

    appTest('History filters are one row and the chart has a scale', (app) async {
      await app.unlock();
      await app.tap(find.byKey(const ValueKey('tab-history')));
      final filters = find.descendant(
          of: find.byKey(const ValueKey('history-filters')), matching: find.byType(AppButton));
      expect(filters, findsNWidgets(6));
      expect({for (var i = 0; i < 6; i++) app.tester.getTopLeft(filters.at(i)).dy}, hasLength(1));
      expect(find.text('Money out each day'), findsOneWidget);
      expect(find.textContaining('Top line '), findsOneWidget);
      expect(find.textContaining('·'), findsNothing);
      // the row scrolls to both screen edges, and starts on the page margin
      final row = find.byKey(const ValueKey('history-filters'));
      expect(app.tester.getTopLeft(row).dx, 0);
      expect(app.tester.getTopRight(row).dx, 360);
      expect(app.tester.getTopLeft(filters.first).dx, 20);
      await app.tester.drag(row, const Offset(-600, 0));
      await app.settle();
      expect(app.tester.getTopRight(filters.last).dx, closeTo(340, 0.01));
    }, size: const Size(360, 800));

    appTest('an empty friend list has one Friends heading', (app) async {
      await app.tap(find.byKey(const ValueKey('tab-friends')));
      // the tab bar and the page title
      expect(find.text('Friends'), findsNWidgets(2));
      expect(find.text('Friends you add can send you money requests.'), findsOneWidget);
    }, setup: (server) => server.friends['friends'] = []);

    appTest('Welcome has no slogan', (app) async {
      expect(find.text('A wallet for EGP payments.'), findsNothing);
      expect(button('Log in'), findsOneWidget);
    }, isLoggedIn: false);

    appTest('card expiry and CVV are in the mono font', (app) async {
      await app.tap(find.byKey(const ValueKey('tab-card')));
      for (final text in ['Expires 12/26', 'CVV •••']) {
        expect(app.tester.widget<Text>(find.text(text)).style!.fontFamily, 'JetBrains Mono');
      }
    }, setup: (server) => server.makeCard());
  });
}
