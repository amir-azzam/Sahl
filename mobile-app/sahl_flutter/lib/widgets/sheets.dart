import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../state/app_scope.dart';
import '../state/payment_lock.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import 'action.dart';
import 'buttons.dart';
import 'ui.dart';

/// A sheet with [isLocked] can't be dragged or tapped away, and while the value
/// is true neither Back nor Close leaves it.
Future<T?> showSheet<T>(BuildContext context, String title, Widget child, {ValueListenable<bool>? isLocked}) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      isDismissible: isLocked == null,
      enableDrag: isLocked == null,
      builder: (context) => ValueListenableBuilder<bool>(
        valueListenable: isLocked ?? const AlwaysStoppedAnimation(false),
        builder: (context, locked, content) => PopScope(
          canPop: !locked,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20, 20, 20, 24 + MediaQuery.viewInsetsOf(context).bottom),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(title, style: Theme.of(context).textTheme.titleLarge)),
                    RoundIconButton('close',
                        label: 'Close', onPressed: locked ? null : () => Navigator.pop(context)),
                  ],
                ),
                const SizedBox(height: 8),
                content!,
              ],
            ),
          ),
        ),
        child: child,
      ),
    );

/// Asks for the PIN, then runs [onPin]. True when it worked.
Future<bool> askPin(
  BuildContext context, {
  required String title,
  required String button,
  required Future<void> Function(String pin) onPin,
  List<Widget> rows = const [],
  String? text,
  String? hiddenButton,
}) async {
  final services = AppScope.read(context);
  final payments = services.payments;
  if (payments.value) {
    services.toast(paymentBusyText);
    return false;
  }
  if (payments.isAsking) return false;
  payments.isAsking = true;
  try {
    final done = await showSheet<bool>(
      context,
      title,
      _PinForm(rows: rows, text: text, button: button, hiddenButton: hiddenButton, onPin: onPin),
      isLocked: payments,
    );
    return done ?? false;
  } finally {
    payments.isAsking = false;
  }
}

/// The older money paths don't take a PIN, so it is checked with the login path first.
Future<bool> askPinThen(
  BuildContext context, {
  required String title,
  required String button,
  required Future<void> Function() action,
  List<Widget> rows = const [],
}) {
  final services = AppScope.read(context);
  return askPin(context, title: title, button: button, rows: rows, onPin: (pin) async {
    await services.api.login(services.wallet.profile!.phone, pin);
    await action();
  });
}

/// Shows the amounts after the right PIN.
Future<bool> showMoney(BuildContext context) {
  final services = AppScope.read(context);
  return askPinThen(context,
      title: 'Show balance', button: 'Show balance', action: () async => services.privacy.showMoney());
}

void toggleMoney(BuildContext context) {
  final privacy = AppScope.read(context).privacy;
  if (privacy.isHidden) {
    showMoney(context);
  } else {
    privacy.hideMoney();
  }
}

/// "Fee (1%)" rows for the PIN sheet.
List<Widget> paymentRows(int amount, {String? to, String amountLabel = 'Amount', bool isHidden = false}) {
  String show(int value) => isHidden ? hiddenMoney : formatEgp(value);
  return [
    if (to != null) DetailRow('To', to),
    DetailRow(amountLabel, show(amount)),
    DetailRow('Fee (1%)', show(feeOf(amount))),
    DetailRow('Total from wallet', show(amount + feeOf(amount)), isTotal: true),
  ];
}

class _PinForm extends StatefulWidget {
  const _PinForm(
      {required this.rows, required this.text, required this.button, required this.hiddenButton, required this.onPin});

  final List<Widget> rows;
  final String? text;
  final String button;

  /// replaces [button] while money is hidden, when [button] names an amount
  final String? hiddenButton;
  final Future<void> Function(String pin) onPin;

  @override
  State<_PinForm> createState() => _PinFormState();
}

class _PinFormState extends State<_PinForm> with ActionRunner {
  final _pin = TextEditingController();

  @override
  void dispose() {
    _pin.dispose();
    super.dispose();
  }

  Future<void> _confirm() => run(() async {
        await AppScope.read(context).payments.run(() => widget.onPin(_pin.text));
        if (mounted) Navigator.pop(context, true);
      });

  @override
  Widget build(BuildContext context) {
    final isReady = _pin.text.length == 4;
    final isMasked = widget.hiddenButton != null && AppScope.of(context).privacy.isHidden;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ...widget.rows,
        if (widget.text != null) Text(widget.text!, style: sans(14, 20)),
        const SizedBox(height: 12),
        PinField(controller: _pin, autofocus: true, onChanged: (_) => setState(() => error = '')),
        ErrorText(error),
        const SizedBox(height: 16),
        AppButton(
          isMasked ? widget.hiddenButton! : widget.button,
          isBusy: isBusy,
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady ? _confirm : () => setState(() => error = 'Enter your 4-digit PIN.'),
        ),
      ],
    );
  }
}
