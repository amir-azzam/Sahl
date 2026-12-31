import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../util/money.dart';
import '../widgets/buttons.dart';
import '../widgets/receipt.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';

class TuitionScreen extends StatefulWidget {
  const TuitionScreen({super.key});

  @override
  State<TuitionScreen> createState() => _TuitionScreenState();
}

class _TuitionScreenState extends State<TuitionScreen> {
  final _student = TextEditingController();
  final _amount = TextEditingController();
  List<Institution>? _places;
  String _error = '';
  String _kind = 'College';
  Institution? _place;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _student.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = '');
    try {
      final places = await AppScope.read(context).api.institutions();
      if (mounted) setState(() => _places = places);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _pay(Institution place, int amount) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    final student = _student.text.trim();
    Receipt? receipt;
    final isDone = await askPinThen(
      context,
      title: 'Confirm tuition',
      button: 'Pay ${formatEgp(amount + feeOf(amount))}',
      rows: [DetailRow('Student ID', student), ...paymentRows(amount, to: place.name)],
      action: () async => receipt = await services.api.payTuition(place.id, student, amount),
    );
    if (!isDone) return;
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
        builder: (_) => ReceiptScreen(
            title: 'Tuition paid', rows: receiptRows(receipt!, amountLabel: 'Amount', to: place.name))));
  }

  @override
  Widget build(BuildContext context) {
    final places = _places;
    final place = _place;
    final money = readMoney(_amount.text);
    final amount = money.piastres;
    final isReady = place != null && _student.text.trim().isNotEmpty && amount != null;
    return SahlPage(
      title: 'Tuition',
      children: [
        if (places == null)
          LoadMessage(error: _error, onRetry: _load)
        else ...[
          Segmented(
            options: const ['College', 'School'],
            selected: _kind,
            onSelected: (kind) => setState(() {
              _kind = kind;
              _place = null;
            }),
          ),
          const SizedBox(height: 12),
          if (place == null)
            for (final item in places.where((p) => p.kind == _kind))
              ListRow(
                leading: const Avatar(icon: 'tuition'),
                title: item.name,
                onTap: () => setState(() => _place = item),
              )
          else ...[
            ListRow(
              leading: const Avatar(icon: 'tuition'),
              title: place.name,
              end: TextLink('Change', onPressed: () => setState(() => _place = null)),
            ),
            const SizedBox(height: 12),
            LabeledField(label: 'Student ID', controller: _student, maxLength: 30, onChanged: (_) => setState(() {})),
            const SizedBox(height: 16),
            AmountField(controller: _amount, error: money.error, onChanged: (_) => setState(() {})),
            const SizedBox(height: 16),
            ...feeRows(amount),
            const SizedBox(height: 24),
            AppButton(
              'Pay tuition',
              look: isReady ? ButtonLook.filled : ButtonLook.idle,
              onPressed: isReady
                  ? () => _pay(place, amount)
                  : () => AppScope.read(context).toast('Enter the student ID and an amount first.'),
            ),
          ],
        ],
      ],
    );
  }
}
