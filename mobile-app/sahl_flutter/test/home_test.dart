import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/app.dart';
import 'support/fake_server.dart';

void locked(FakeServer server) {
  server
    ..walletAccess = 'withdraw_only'
    ..kycStatus = 'unverified'
    ..kycPaused = true
    ..notifications = [notice('account_paused', 'warning', 'Your account is paused', 'upload_id')];
}

bool isEnabled(TestApp app, String key) =>
    app.tester.widget<InkWell>(find.byKey(ValueKey(key))).onTap != null;

const services = ['service-bills', 'service-tuition', 'service-phone'];

void main() {
  appTest('amounts stay out of the screen until the PIN', (app) async {
    expect(find.textContaining('12,450'), findsNothing);
    expect(find.textContaining('505.00'), findsNothing);
    expect(find.textContaining('990.00'), findsNothing);
    expect(find.textContaining('••••••'), findsWidgets);

    await app.tapText('Show');
    await app.pin('Show balance', '9999');
    expect(find.text('Wrong PIN.'), findsOneWidget);
    expect(find.textContaining('12,450'), findsNothing);
    await app.pin('Show balance');

    expect(find.textContaining('12,450.00'), findsWidgets);
    expect(find.text('−505.00\u00a0EGP'), findsOneWidget);
    await app.tapText('Hide');
    expect(find.textContaining('12,450'), findsNothing);
  });

  appTest('money hides when the app leaves the screen', (app) async {
    await app.unlock();
    app.tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await app.settle();
    expect(find.textContaining('12,450'), findsNothing);
    app.tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  });

  appTest('a full wallet has every action', (app) async {
    for (final key in ['action-send', 'action-receive', 'action-deposit', 'action-withdraw', ...services]) {
      expect(isEnabled(app, key), isTrue, reason: key);
    }
  });

  for (final hasCard in [false, true]) {
    appTest('a paused wallet keeps only Receive, Withdraw and Card (card: $hasCard)', (app) async {
      for (final key in ['action-send', 'action-deposit', ...services]) {
        expect(isEnabled(app, key), isFalse, reason: key);
      }
      await app.tap(find.byKey(const ValueKey('action-receive')));
      expect(find.text('010 0000 0001'), findsOneWidget);
      await app.tap(find.byTooltip('Close'));
      expect(isEnabled(app, 'action-withdraw'), isTrue);
      await app.tap(find.byKey(const ValueKey('tab-card')));
      expect(find.text('Show card details'), hasCard ? findsOneWidget : findsNothing);
      if (!hasCard) {
        expect(find.text('This service is locked until we approve your National ID.'), findsOneWidget);
      }
    }, setup: (server) {
      locked(server);
      if (hasCard) server.makeCard();
    });
  }

  for (final (id, level, title, action, button, access) in const [
    ('account_paused', 'warning', 'Your account is paused', 'upload_id', 'Upload National ID', 'withdraw_only'),
    ('kyc_pending', 'info', 'We are checking your National ID', 'view_status', 'View status', 'withdraw_only'),
    ('kyc_pending', 'info', 'We are checking your ID', 'view_status', 'View status', 'full'),
    ('kyc_rejected', 'error', 'Your National ID was rejected', 'upload_id', 'Upload National ID', 'withdraw_only'),
    ('kyc_rejected', 'error', 'Your National ID was rejected', 'upload_id', 'Upload', 'full'),
    ('kyc_upload', 'warning', 'Upload your ID by 6 Jan 2027', 'upload_id', 'Upload', 'full'),
    ('kyc_upload', 'warning', 'Verify your identity', 'upload_id', 'Upload National ID', 'withdraw_only'),
  ]) {
    appTest('notice "$title" with $access has one button, $button', (app) async {
      expect(find.text(title), findsOneWidget);
      expect(find.text(button), findsOneWidget);
      await app.tapText(button);
      expect(find.text('National ID'), findsOneWidget);
    }, setup: (server) {
      server
        ..walletAccess = access
        ..kycStatus = 'unverified'
        ..kycDeadline = '2027-01-06T14:00:00+02:00'
        ..notifications = [notice(id, level, title, action)];
    });
  }

  appTest('a waiting request and a waiting deposit show on Home', (app) async {
    expect(find.text('Mona Adel asks you for ••••••\u00a0EGP'), findsOneWidget);
    expect(find.textContaining('75.00'), findsNothing);
    expect(find.text('Pending bank approval'), findsOneWidget);
    expect(find.textContaining('495.00'), findsNothing);
  }, setup: (server) {
    server.addRequest(1, isMine: false);
    server.deposits.add({
      'id': 1, 'amount': '500.00', 'fee': '5.00', 'net_amount': '495.00', 'status': 'pending',
      'ref_id': null, 'created_at': '2026-12-30T10:00:00Z', 'decided_at': null,
    });
  });

  appTest('an ended token goes back to the welcome page', (app) async {
    app.server.overrides['me/'] = (_) => jsonError(401, 'Invalid token.');
    await app.services.wallet.refreshAll();
    await app.settle();
    expect(find.text('Your session ended. Please log in again.'), findsOneWidget);
    expect(find.text('Create account'), findsOneWidget);
  });

  appTest('register opens the National ID page', (app) async {
    await app.tapText('Create account');
    await app.type('Name', 'Ahmed Hassan');
    await app.type('Phone number', '01000000001');
    await app.type('New PIN', '1234');
    await app.type('PIN again', '1234');
    await app.tapText('Create account');
    expect(find.text('National ID'), findsOneWidget);
    expect(app.server.count('POST', 'register/'), 1);
  }, isLoggedIn: false, setup: (server) {
    server
      ..kycStatus = 'unverified'
      ..walletAccess = 'withdraw_only';
  });

  appTest('a new server address is saved and used', (app) async {
    await app.tap(find.byTooltip('Server settings'));
    await app.type('Server address', 'http://10.0.2.2:8012');
    await app.tapText('Save');
    expect(app.services.session.server, 'http://10.0.2.2:8012');
    expect(app.services.session.isLoggedIn, isFalse);
  }, isLoggedIn: false);
}
