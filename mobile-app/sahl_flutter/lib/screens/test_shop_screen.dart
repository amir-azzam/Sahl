import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../state/app_scope.dart';
import '../state/privacy.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

/// Turns "1226" into "12/26".
class _ExpiryFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length > 4) digits = digits.substring(0, 4);
    final text = digits.length > 2 ? '${digits.substring(0, 2)}/${digits.substring(2)}' : digits;
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}

/// There is no real bank behind the card, so this small shop tries it.
class TestShopScreen extends StatefulWidget {
  const TestShopScreen({super.key});

  @override
  State<TestShopScreen> createState() => _TestShopScreenState();
}

class _TestShopScreenState extends State<TestShopScreen> with ActionRunner, WidgetsBindingObserver {
  final _number = TextEditingController();
  final _expiry = TextEditingController();
  final _cvv = TextEditingController();
  final _shop = TextEditingController();
  final _amount = TextEditingController();
  bool _wasShown = false;
  Timer? _forget;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _forget?.cancel();
    for (final controller in [_number, _expiry, _cvv, _shop, _amount]) {
      controller.dispose();
    }
    super.dispose();
  }

  // typed card details never stay on a screen that is out of sight
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) setState(_clearCard);
  }

  void _clearCard() {
    _forget?.cancel();
    _number.clear();
    _expiry.clear();
    _cvv.clear();
  }

  /// 30 seconds after the last key in the number, expiry date or CVV, typed by hand or not.
  void _typedCard(String _) {
    _forget?.cancel();
    _forget = Timer(secretsTime, () => setState(_clearCard));
    setState(() => error = '');
  }

  // copied card details go away when the 30-second reveal ends
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final isShown = AppScope.of(context).privacy.secrets != null;
    if (_wasShown && !isShown) _clearCard();
    _wasShown = isShown;
  }

  Future<void> _unlock() async {
    final services = AppScope.read(context);
    final card = services.wallet.card!;
    await askPin(
      context,
      title: 'Unlock card',
      button: 'Unlock card',
      onPin: (pin) => services.privacy.reveal(card.id, () => services.api.revealCard(pin)),
    );
  }

  void _fill() {
    final secrets = AppScope.read(context).privacy.secrets!;
    setState(() {
      _number.text = secrets.number;
      _expiry.text = secrets.expiry;
      _cvv.text = secrets.cvv;
    });
  }

  Future<void> _buy(int amount) => run(() async {
        final services = AppScope.read(context);
        final card = await services.payments.run(() => services.api
            .buyWithCard(_number.text, _expiry.text, _cvv.text, _shop.text.trim(), amount));
        services.wallet.setCard(card);
        services.toast('Bought for ${formatEgp(amount)}');
        if (mounted) Navigator.pop(context);
      });

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    if (!(services.wallet.card?.isLive ?? false)) {
      return const SahlPage(title: 'Test shop', children: [Text('This card no longer works.')]);
    }
    final money = readMoney(_amount.text);
    final isReady = _number.text.length == 16 &&
        _expiry.text.length == 5 &&
        _cvv.text.length == 3 &&
        _shop.text.trim().isNotEmpty &&
        money.piastres != null;
    void changed(String _) => setState(() => error = '');
    final isShown = services.privacy.secrets != null;
    return SahlPage(
      title: 'Test shop',
      children: [
        Text('Only for testing.', style: sans(14, 20)),
        Align(
          alignment: Alignment.centerLeft,
          child: TextLink(isShown ? 'Fill in this card' : 'Unlock card with PIN',
              onPressed: isShown ? _fill : _unlock),
        ),
        const SizedBox(height: 8),
        LabeledField(
            label: 'Card number',
            controller: _number,
            hint: '16 digits',
            isMono: true,
            keyboard: TextInputType.number,
            formatters: [DigitsFormatter()],
            maxLength: 16,
            onChanged: _typedCard),
        const SizedBox(height: 16),
        LabeledField(
            label: 'Expiry date',
            controller: _expiry,
            hint: 'MM/YY',
            isMono: true,
            keyboard: TextInputType.number,
            formatters: [_ExpiryFormatter()],
            onChanged: _typedCard),
        const SizedBox(height: 16),
        LabeledField(
            label: 'CVV',
            controller: _cvv,
            hint: '3 digits',
            isMono: true,
            keyboard: TextInputType.number,
            formatters: [DigitsFormatter()],
            maxLength: 3,
            onChanged: _typedCard),
        const SizedBox(height: 16),
        LabeledField(label: 'Shop name', controller: _shop, hint: 'Online book shop', maxLength: 60, onChanged: changed),
        const SizedBox(height: 16),
        AmountField(controller: _amount, error: money.error, onChanged: changed),
        ErrorText(error),
        const SizedBox(height: 24),
        AppButton(
          'Buy',
          isBusy: isBusy,
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady ? () => _buy(money.piastres!) : () => setState(() => error = 'Fill in every field.'),
        ),
      ],
    );
  }
}
