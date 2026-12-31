import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../state/app_scope.dart';

/// Runs one button action at a time and keeps its error for the screen.
mixin ActionRunner<T extends StatefulWidget> on State<T> {
  bool isBusy = false;
  String error = '';

  Future<void> run(Future<void> Function() action) async {
    if (isBusy) return;
    final services = AppScope.read(context);
    setState(() {
      isBusy = true;
      error = '';
    });
    try {
      await action();
    } on ApiException catch (e) {
      // staff may have paused the account a moment ago
      if (e.status == 403) services.wallet.refreshProfile();
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => isBusy = false);
    }
  }
}
