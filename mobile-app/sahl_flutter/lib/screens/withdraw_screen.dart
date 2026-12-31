import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/icons.dart';
import '../widgets/receipt.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

const _atm = 'Sahl ATM';
const _agent = 'Agent';

/// Cash from a Sahl ATM with an SMS code, or from an agent.
class WithdrawScreen extends StatefulWidget {
  const WithdrawScreen({super.key});

  @override
  State<WithdrawScreen> createState() => _WithdrawScreenState();
}

class _WithdrawScreenState extends State<WithdrawScreen> with ActionRunner {
  final _amount = TextEditingController();
  final _agentAmount = TextEditingController();
  final _code = TextEditingController();
  String _mode = _atm;
  int? _cash;
  AtmRequest? _request;
  Receipt? _receipt;
  Timer? _clock;

  @override
  void initState() {
    super.initState();
    _loadCash();
  }

  @override
  void dispose() {
    _clock?.cancel();
    _amount.dispose();
    _agentAmount.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _loadCash() async {
    final services = AppScope.read(context);
    if (!(services.wallet.profile?.simulatorsEnabled ?? false)) return;
    try {
      final cash = await services.api.atmCash();
      if (mounted) setState(() => _cash = cash);
    } on ApiException {
      // the line with the cash amount stays away
    }
  }

  void _setRequest(AtmRequest? request) {
    _clock?.cancel();
    _code.clear();
    setState(() => _request = request);
    if (request != null) {
      _clock = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
    }
  }

  Future<void> _askForCode(int amount) => run(() async {
        final services = AppScope.read(context);
        final request = await services.api.requestAtmCode(services.wallet.profile!.phone, amount);
        if (mounted) _setRequest(request);
      });

  Future<void> _withdraw() => run(() async {
        final services = AppScope.read(context);
        try {
          final receipt =
              await services.payments.run(() => services.api.atmWithdraw(_request!.requestId, _code.text));
          services.wallet.refreshAll();
          if (!mounted) return;
          _loadCash();
          _setRequest(null);
          setState(() => _receipt = receipt);
        } on ApiException catch (e) {
          if (mounted) {
            _code.clear();
            // the server cancelled this code, so only a new one can work
            if (e.message.contains('Ask for a new one')) _setRequest(null);
          }
          rethrow;
        }
      });

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final digits = digitsOnly(data?.text ?? '');
    if (digits.length == 6 && mounted) setState(() => _code.text = digits);
  }

  void _type(String key) {
    setState(() {
      error = '';
      if (key == 'erase') {
        if (_code.text.isNotEmpty) _code.text = _code.text.substring(0, _code.text.length - 1);
      } else if (_code.text.length < 6) {
        _code.text += key;
      }
    });
  }

  Future<void> _fillAll() async {
    final services = AppScope.read(context);
    // "All" would give the balance away, so it needs the balance on screen
    if (services.privacy.isHidden && !await showMoney(context)) return;
    final profile = services.wallet.profile;
    if (profile == null || !mounted) return;
    final most = mostWithFee(profile.balance);
    setState(() => _agentAmount.text = most > 0 ? piastresToApi(most) : '');
  }

  Future<void> _agentWithdraw(int amount) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    Receipt? receipt;
    final isDone = await askPinThen(
      context,
      title: 'Confirm withdrawal',
      button: 'Withdraw ${formatEgp(amount)}',
      rows: paymentRows(amount, amountLabel: 'Cash to withdraw'),
      action: () async => receipt = await services.api.cashOut(amount),
    );
    if (!isDone) return;
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
        builder: (_) => ReceiptScreen(
            title: 'Cash withdrawn', rows: receiptRows(receipt!, amountLabel: 'Cash withdrawn'))));
  }

  @override
  Widget build(BuildContext context) {
    final profile = AppScope.of(context).wallet.profile;
    if (profile == null) return const Scaffold();
    final isAtm = profile.simulatorsEnabled && _mode == _atm;
    final request = _request;
    final receipt = _receipt;

    if (isAtm && receipt != null) {
      return SahlPage(title: 'Cardless ATM', children: _done(profile, receipt));
    }
    return SahlPage(
      title: isAtm ? 'Cardless ATM' : 'Withdraw',
      actions: [
        if (isAtm && request != null) ...[
          TextLink('Change amount', onPressed: () {
            error = '';
            _setRequest(null);
          }),
          const SizedBox(width: 12),
        ],
      ],
      children: [
        if (profile.simulatorsEnabled && request == null) ...[
          Segmented(
            options: const [_atm, _agent],
            selected: _mode,
            onSelected: (mode) => setState(() {
              _mode = mode;
              error = '';
            }),
          ),
          const SizedBox(height: 16),
        ],
        if (!isAtm) ..._agentForm(profile) else if (request == null) ..._amountStep() else ..._codeStep(profile, request),
      ],
    );
  }

  List<Widget> _agentForm(Profile profile) {
    final money = readMoney(_agentAmount.text);
    final amount = money.piastres;
    final keepsOne = amount != null &&
        amount == mostWithFee(profile.balance) &&
        profile.balance - amount - feeOf(amount) == 1;
    return [
      AmountField(
        label: 'Cash to withdraw',
        controller: _agentAmount,
        error: money.error,
        onChanged: (_) => setState(() => error = ''),
      ),
      Align(alignment: Alignment.centerRight, child: TextLink('All', onPressed: _fillAll)),
      if (keepsOne)
        Text('0.01 EGP stays in your wallet. You can withdraw it next, without a fee.', style: sans(13, 20)),
      ...feeRows(amount, amountLabel: 'Cash to withdraw'),
      const SizedBox(height: 24),
      AppButton(
        'Withdraw cash',
        look: amount == null ? ButtonLook.idle : ButtonLook.filled,
        onPressed: amount == null
            ? () => AppScope.read(context).toast('Enter an amount first.')
            : () => _agentWithdraw(amount),
      ),
    ];
  }

  Widget _cashLine() {
    final c = SahlColors.of(context);
    return Text.rich(TextSpan(children: [
      TextSpan(text: 'Cash available in Sahl ATMs: ', style: sans(13, 20, 400, c.secondary)),
      TextSpan(text: formatEgp(_cash!), style: sans(13, 20, 600, c.ink)),
    ]));
  }

  List<Widget> _amountStep() {
    final money = readMoney(_amount.text);
    final amount = money.piastres;
    return [
      if (_cash != null) ...[_cashLine(), const SizedBox(height: 16)],
      AmountField(
        label: 'Cash to withdraw',
        controller: _amount,
        error: money.error,
        onChanged: (_) => setState(() => error = ''),
      ),
      const SizedBox(height: 12),
      ...feeRows(amount, amountLabel: 'Cash to withdraw'),
      ErrorText(error),
      const SizedBox(height: 24),
      AppButton(
        'Send SMS code',
        isBusy: isBusy,
        look: amount == null ? ButtonLook.idle : ButtonLook.filled,
        onPressed: amount == null
            ? () => setState(() => error = 'Enter an amount first.')
            : () => _askForCode(amount),
      ),
    ];
  }

  List<Widget> _codeStep(Profile profile, AtmRequest request) {
    final c = SahlColors.of(context);
    final left = request.expiresAt.difference(now());
    final isOver = left <= Duration.zero;
    final isReady = _code.text.length == 6 && !isOver;
    return [
      if (_cash != null) ...[_cashLine(), const SizedBox(height: 8)],
      DetailRow('Cash to withdraw', formatEgp(request.amount)),
      DetailRow('Fee (1%)', formatEgp(request.fee)),
      const Divider(height: 17),
      DetailRow('Total from wallet', formatEgp(request.total), isTotal: true),
      const SizedBox(height: 16),
      Text('Stand at a Sahl ATM.', style: sans(15, 24, 600)),
      Text('Cash dispenses after you tap Withdraw cash.', style: sans(14, 20, 400, c.secondary)),
      const SizedBox(height: 16),
      Row(
        children: [
          Text('SMS code', style: sans(15, 24, 600)),
          const SizedBox(width: 12),
          Text(
            isOver ? 'Expired' : '${minutesLeft(left)} left',
            style: sans(13, 20, 400, c.secondary).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
          ),
        ],
      ),
      Text.rich(TextSpan(children: [
        TextSpan(text: 'Code sent to ', style: sans(13, 20, 400, c.secondary)),
        TextSpan(text: phoneText(profile.phone), style: mono(13, 20, 500, c.secondary)),
      ])),
      const SizedBox(height: 16),
      _CodeBoxes(controller: _code, onChanged: () => setState(() => error = '')),
      Align(alignment: Alignment.centerRight, child: TextLink('Paste code', onPressed: _paste)),
      ErrorText(isOver ? 'This code expired. Change the amount to ask for a new one.' : error),
      _Keypad(onKey: _type),
      const SizedBox(height: 16),
      AppButton(
        'Withdraw cash',
        isBusy: isBusy,
        look: isReady ? ButtonLook.filled : ButtonLook.idle,
        onPressed: isReady ? _withdraw : () => setState(() => error = 'Enter the 6 digits of the code.'),
      ),
    ];
  }

  List<Widget> _done(Profile profile, Receipt receipt) => [
        Text('Cash withdrawn. Take your cash and your receipt.', style: sans(17, 24, 600)),
        const SizedBox(height: 8),
        PaperReceipt(rows: [
          ('Phone number', phoneText(profile.phone)),
          ('Time', dateAndTime(receipt.time)),
          ('Cash withdrawn', formatEgp(receipt.amount)),
          ('Fee (1%)', formatEgp(receipt.fee)),
          ('Total from wallet', formatEgp(receipt.amount + receipt.fee)),
          ('Reference', receipt.ref),
        ]),
        const SizedBox(height: 16),
        AppButton('Done', onPressed: () => Navigator.popUntil(context, (route) => route.isFirst)),
      ];
}

/// Six boxes drawn over one real field, so the code can also be pasted.
class _CodeBoxes extends StatelessWidget {
  const _CodeBoxes({required this.controller, required this.onChanged});

  final TextEditingController controller;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final code = controller.text;
    return SizedBox(
      height: 60,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ExcludeSemantics(
            child: Row(
              children: [
                for (var i = 0; i < 6; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(
                    child: Container(
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: c.surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: i == code.length ? c.accent : c.edge, width: i == code.length ? 2 : 1),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(i < code.length ? code[i] : '', style: mono(28, 32, 500, c.ink)),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          Opacity(
            opacity: 0,
            child: Semantics(
              label: 'SMS code',
              child: TextField(
                key: const ValueKey('code-field'),
                controller: controller,
                // the number keys below type the code, so no system keyboard opens
                keyboardType: TextInputType.none,
                showCursor: false,
                expands: true,
                maxLines: null,
                inputFormatters: [DigitsFormatter(), LengthLimitingTextInputFormatter(6)],
                onChanged: (_) => onChanged(),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Keypad extends StatelessWidget {
  const _Keypad({required this.onKey});

  final ValueChanged<String> onKey;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Column(
      children: [
        for (final row in const [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'erase']])
          Row(
            children: [
              for (final key in row)
                Expanded(
                  child: key.isEmpty
                      ? const SizedBox()
                      : TextButton(
                          key: ValueKey('key-$key'),
                          onPressed: () => onKey(key),
                          style: TextButton.styleFrom(minimumSize: const Size(44, 52), foregroundColor: c.ink),
                          child: key == 'erase'
                              ? Semantics(label: 'Erase', child: SahlIcon('erase', size: 24, color: c.ink))
                              : Text(key, style: sans(24, 32, 500, c.ink)),
                        ),
                ),
            ],
          ),
      ],
    );
  }
}
