import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:meta/meta.dart';
import 'package:sahl_flutter/app.dart';
import 'package:sahl_flutter/state/app_scope.dart';
import 'package:sahl_flutter/state/session.dart';
import 'package:sahl_flutter/util/dates.dart';
import 'package:sahl_flutter/widgets/buttons.dart';
import 'package:sahl_flutter/widgets/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_server.dart';

class TestApp {
  TestApp(this.tester, this.server, this.services);

  final WidgetTester tester;
  final FakeServer server;
  final Services services;

  Future<void> settle() async {
    await tester.pumpAndSettle();
  }

  Future<void> tap(Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  /// Taps the button with this label, or else the last such text. A screen title can say the same.
  /// While a dialog is open, only the dialog counts.
  Future<void> tapText(String text) {
    final dialog = find.byType(AlertDialog);
    if (dialog.evaluate().isNotEmpty) return tap(find.descendant(of: dialog, matching: find.text(text)));
    final button = find.widgetWithText(AppButton, text);
    return tap(button.evaluate().isNotEmpty ? button.last : find.text(text).last);
  }

  Future<void> type(String label, String text) async {
    final field = find.descendant(
        of: find.byWidgetPredicate((w) => w is LabeledField && w.label == label),
        matching: find.byType(TextField));
    await tester.ensureVisible(field.last);
    await tester.enterText(field.last, text);
    await tester.pumpAndSettle();
  }

  /// Fills the PIN sheet that is open and presses its button.
  Future<void> pin(String button, [String value = '1234']) async {
    await type('Wallet PIN', value);
    await tapText(button);
  }

  Future<void> unlock() async {
    await tapText('Show');
    await pin('Show balance');
  }

  Future<void> open(Widget page) async {
    services.navigator.currentState!.push(MaterialPageRoute(builder: (_) => page));
    await tester.pumpAndSettle();
  }

  Future<void> close() async {
    await tester.pumpWidget(const SizedBox());
    services.dispose();
    await tester.pump(const Duration(seconds: 1));
  }
}

typedef Setup = void Function(FakeServer server);

/// Starts the app on a phone-sized screen against a fake server.
Future<TestApp> startApp(
  WidgetTester tester, {
  Setup? setup,
  bool isLoggedIn = true,
  bool isDark = false,
  Size size = const Size(400, 800),
  double textScale = 1,
  PickPhoto? pickPhoto,
}) async {
  now = () => tester.binding.clock.now();
  tester.view
    ..devicePixelRatio = 1
    ..physicalSize = size;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async => null);
  SharedPreferences.setMockInitialValues({'sahl-dark': isDark});

  final server = FakeServer();
  setup?.call(server);
  final services = Services(
    preferences: await SharedPreferences.getInstance(),
    tokens: MemoryTokenStore(isLoggedIn ? 't' : null),
    client: server.client,
    pickPhoto: pickPhoto ?? (ImageSource source) async => tinyPng,
  );
  await services.load();
  await tester.pumpWidget(SahlApp(services: services));
  await tester.pumpAndSettle();
  return TestApp(tester, server, services);
}

/// A widget test that always closes the app, so no timer stays behind.
@isTest
void appTest(
  String name,
  Future<void> Function(TestApp app) body, {
  Setup? setup,
  bool isLoggedIn = true,
  bool isDark = false,
  Size size = const Size(400, 800),
  double textScale = 1,
  PickPhoto? pickPhoto,
}) {
  testWidgets(name, (tester) async {
    final app = await startApp(tester,
        setup: setup,
        isLoggedIn: isLoggedIn,
        isDark: isDark,
        size: size,
        textScale: textScale,
        pickPhoto: pickPhoto);
    await body(app);
    await app.close();
  });
}
