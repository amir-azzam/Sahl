import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../widgets/buttons.dart';
import '../widgets/receipt.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

const _statusNames = {
  'pending': 'Pending bank approval',
  'approved': 'Added to wallet',
  'declined': 'Declined by the bank',
};

/// A bank deposit. The bank accepts it at once or decides later.
class DepositScreen extends StatefulWidget {
  const DepositScreen({super.key});

  @override
  State<DepositScreen> createState() => _DepositScreenState();
}

class _DepositScreenState extends State<DepositScreen> {
  final _amount = TextEditingController();

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _deposit(int amount) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    DepositResult? result;
    final isDone = await askPinThen(
      context,
      title: 'Confirm deposit',
      button: 'Deposit ${formatEgp(amount)}',
      rows: _rows(amount),
      action: () async => result = await services.api.cashIn(amount),
    );
    if (!isDone) return;
    final receipt = result!.receipt;
    final request = result!.request;
    if (request != null) services.wallet.addDeposit(request);
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
      builder: (_) => receipt != null
          ? ReceiptScreen(title: 'Deposit complete', rows: _depositRows(receipt))
          : PendingDepositScreen(id: request!.id, detail: result!.detail),
    ));
  }

  static List<(String, String)> _depositRows(Receipt receipt) => [
        ('Cash deposited', formatEgp(receipt.amount)),
        ('Fee (1%)', formatEgp(receipt.fee)),
        ('Added to wallet', formatEgp(receipt.amount - receipt.fee)),
        ('Time', dateAndTime(receipt.time)),
        ('Reference', receipt.ref),
      ];

  static List<Widget> _rows(int? amount) {
    String show(int? value) => value == null ? '–' : formatEgp(value);
    return [
      DetailRow('Cash to deposit', show(amount)),
      DetailRow('Fee (1%)', show(amount == null ? null : feeOf(amount))),
      const Divider(height: 17),
      DetailRow('Will be added to wallet', show(amount == null ? null : amount - feeOf(amount)), isTotal: true),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final deposits = AppScope.of(context).wallet.deposits;
    final money = readMoney(_amount.text);
    final amount = money.piastres;
    return SahlPage(
      title: 'Deposit',
      children: [
        AmountField(controller: _amount, error: money.error, onChanged: (_) => setState(() {})),
        const SizedBox(height: 16),
        ..._rows(amount),
        const SizedBox(height: 24),
        AppButton(
          'Deposit',
          look: amount == null ? ButtonLook.idle : ButtonLook.filled,
          onPressed: amount == null
              ? () => AppScope.read(context).toast('Enter an amount first.')
              : () => _deposit(amount),
        ),
        if (deposits.isNotEmpty) const SectionTitle('Your deposits'),
        for (final deposit in deposits)
          ListRow(
            title: _statusNames[deposit.status] ?? deposit.status,
            subtitle: dateAndTime(deposit.createdAt),
            end: MoneyText(deposit.amount),
          ),
      ],
    );
  }
}

/// A deposit that waits for the bank. The same page changes when the bank decides.
class PendingDepositScreen extends StatelessWidget {
  const PendingDepositScreen({super.key, required this.id, this.detail = 'The bank must approve it.'});

  final int id;
  final String detail;

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final deposit = services.wallet.deposits.where((d) => d.id == id).firstOrNull;
    if (deposit == null) return const Scaffold();
    final isPending = deposit.isPending;
    final isApproved = deposit.status == 'approved';
    final isHidden = services.privacy.isHidden;
    String show(int value) => isHidden ? hiddenMoney : formatEgp(value);
    final rows = [
      (isApproved ? 'Cash deposited' : 'Cash to deposit', show(deposit.amount)),
      if (deposit.status != 'declined') ('Fee (1%)', show(deposit.fee)),
      if (deposit.status == 'declined')
        ('Added to wallet', 'Not added')
      else
        (isApproved ? 'Added to wallet' : 'Will be added to wallet', show(deposit.net)),
      ('Status', _statusNames[deposit.status] ?? deposit.status),
      if (deposit.ref != null) ('Reference', deposit.ref!),
    ];
    return SahlPage(
      title: isPending ? 'Deposit request sent' : (isApproved ? 'Deposit complete' : 'Deposit declined'),
      children: [
        if (isPending) ...[
          Text(detail, style: sans(17, 24, 600)),
          const SizedBox(height: 8),
          Text('Your balance does not change until then.', style: sans(14, 20)),
          const SizedBox(height: 16),
        ],
        if (deposit.status == 'declined') ...[
          Text('The bank declined this deposit. Your balance did not change.', style: sans(15, 24, 500)),
          const SizedBox(height: 16),
        ],
        Align(
          alignment: Alignment.centerRight,
          child: PillButton(isHidden ? 'Show' : 'Hide',
              icon: isHidden ? 'eye' : 'hide', onPressed: () => toggleMoney(context)),
        ),
        // only money that arrived gets a paper receipt
        if (isApproved)
          PaperReceipt(rows: rows)
        else
          for (final (label, value) in rows) DetailRow(label, value, isMono: label == 'Reference'),
        const SizedBox(height: 16),
        AppButton('Done', onPressed: () => Navigator.popUntil(context, (route) => route.isFirst)),
      ],
    );
  }
}
