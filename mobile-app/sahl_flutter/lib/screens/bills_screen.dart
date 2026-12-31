import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/receipt.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

class BillsScreen extends StatefulWidget {
  const BillsScreen({super.key});

  @override
  State<BillsScreen> createState() => _BillsScreenState();
}

class _BillsScreenState extends State<BillsScreen> with ActionRunner {
  final _billId = TextEditingController();
  List<Company>? _companies;
  String _loadError = '';
  Company? _company;

  /// A bill, together with the company and number it was looked up for.
  ({Bill bill, Company company, String account})? _quote;
  int _lookup = 0; // goes up with each check and each change of the inputs

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _billId.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loadError = '');
    try {
      final companies = await AppScope.read(context).api.companies();
      if (mounted) setState(() => _companies = companies);
    } on ApiException catch (e) {
      if (mounted) setState(() => _loadError = e.message);
    }
  }

  void _forgetQuote() {
    _lookup++;
    _quote = null;
    error = '';
  }

  void _choose(Company? company) {
    _billId.clear();
    setState(() {
      _company = company;
      _forgetQuote();
    });
  }

  Future<void> _check() => run(() async {
        final company = _company!;
        final account = _billId.text;
        final mine = ++_lookup;
        // an old answer must not put its amount beside another bill number
        bool isOld() => !mounted || mine != _lookup || company != _company || account != _billId.text;
        try {
          final bill = await AppScope.read(context).api.checkBill(company, account);
          if (!isOld()) setState(() => _quote = (bill: bill, company: company, account: account));
        } on ApiException {
          if (!isOld()) rethrow;
        }
      });

  Future<void> _pay(Company company, Bill bill, String billId) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    Receipt? receipt;
    final isDone = await askPinThen(
      context,
      title: 'Confirm bill',
      button: 'Pay ${formatEgp(bill.amount + bill.fee)}',
      rows: paymentRows(bill.amount, to: company.name),
      action: () async => receipt = await services.api.payBill(company, billId),
    );
    if (!isDone) return;
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
        builder: (_) => ReceiptScreen(
            title: 'Bill paid', rows: receiptRows(receipt!, amountLabel: 'Amount', to: company.name))));
  }

  @override
  Widget build(BuildContext context) {
    final companies = _companies;
    final company = _company;
    final quote = _quote;
    final bill = quote != null && quote.company == company && quote.account == _billId.text ? quote.bill : null;
    final phone = AppScope.of(context).wallet.profile?.phone ?? '';
    final canCheck = company != null && (company.usesPhone || _billId.text.isNotEmpty);
    return SahlPage(
      title: 'Bills',
      children: [
        if (companies == null)
          LoadMessage(error: _loadError, onRetry: _load)
        else if (company == null)
          for (final item in companies)
            ListRow(
              leading: const Avatar(icon: 'bills'),
              title: item.name,
              subtitle: item.category,
              onTap: () => _choose(item),
            )
        else ...[
          ListRow(
            leading: const Avatar(icon: 'bills'),
            title: company.name,
            subtitle: company.category,
            end: TextLink('Change', onPressed: () => _choose(null)),
          ),
          const SizedBox(height: 12),
          if (company.usesPhone)
            DetailRow('Phone number', phoneText(phone), isMono: true)
          else
            LabeledField(
              label: company.idLabel,
              controller: _billId,
              keyboard: TextInputType.number,
              formatters: [DigitsFormatter()],
              maxLength: 20,
              onChanged: (_) => setState(_forgetQuote),
            ),
          const SizedBox(height: 16),
          if (bill != null && bill.amount > 0) ...feeRows(bill.amount),
          if (bill != null && bill.amount == 0) Text("No bills. You're good to go.", style: sans(15, 24, 600)),
          ErrorText(error),
          const SizedBox(height: 16),
          if (bill != null && bill.amount > 0)
            AppButton('Pay bill', onPressed: () => _pay(company, bill, quote!.account))
          else
            AppButton(
              'Check bill',
              isBusy: isBusy,
              look: canCheck ? ButtonLook.filled : ButtonLook.idle,
              onPressed: canCheck ? _check : () => setState(() => error = 'Enter the ${company.idLabel} first.'),
            ),
        ],
      ],
    );
  }
}
