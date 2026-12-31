import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../widgets/buttons.dart';
import '../widgets/receipt.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

class RechargeScreen extends StatefulWidget {
  const RechargeScreen({super.key});

  @override
  State<RechargeScreen> createState() => _RechargeScreenState();
}

class _RechargeScreenState extends State<RechargeScreen> {
  final _amount = TextEditingController();

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _recharge(int amount) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    Receipt? receipt;
    final isDone = await askPinThen(
      context,
      title: 'Confirm recharge',
      button: 'Pay ${formatEgp(amount + feeOf(amount))}',
      rows: [
        DetailRow('Credit you get (70%)', formatEgp(rechargeCredit(amount))),
        ...paymentRows(amount),
      ],
      action: () async => receipt = await services.api.recharge(amount),
    );
    if (!isDone) return;
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
        builder: (_) => ReceiptScreen(
            title: 'Recharge done', rows: receiptRows(receipt!, amountLabel: 'Amount', to: 'Mobile credit'))));
  }

  @override
  Widget build(BuildContext context) {
    final profile = AppScope.of(context).wallet.profile;
    if (profile == null) return const Scaffold();
    final money = readMoney(_amount.text);
    final amount = money.piastres;
    return SahlPage(
      title: 'Mobile recharge',
      children: [
        DetailRow('Mobile number', phoneText(profile.phone), isMono: true),
        const SizedBox(height: 8),
        AmountField(controller: _amount, error: money.error, onChanged: (_) => setState(() {})),
        const SizedBox(height: 16),
        DetailRow('Credit you get (70%)', amount == null ? '–' : formatEgp(rechargeCredit(amount))),
        ...feeRows(amount),
        const SizedBox(height: 24),
        AppButton(
          'Recharge',
          look: amount == null ? ButtonLook.idle : ButtonLook.filled,
          onPressed: amount == null
              ? () => AppScope.read(context).toast('Enter an amount first.')
              : () => _recharge(amount),
        ),
      ],
    );
  }
}
