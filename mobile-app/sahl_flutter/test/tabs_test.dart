import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/app.dart';

void main() {
  appTest('four tabs: Home, Card, Friends, History', (app) async {
    final keys = app.tester
        .widgetList<InkWell>(find.byType(InkWell))
        .map((w) => w.key)
        .whereType<ValueKey<String>>()
        .map((k) => k.value)
        .where((v) => v.startsWith('tab-'))
        .toList();
    expect(keys, ['tab-home', 'tab-card', 'tab-friends', 'tab-history']);
    await app.tap(find.byKey(const ValueKey('tab-history')));
    expect(find.text('Money in'), findsOneWidget);
    await app.tester.binding.handlePopRoute();
    await app.settle();
    expect(find.text('Wallet balance'), findsOneWidget);
  });
}
