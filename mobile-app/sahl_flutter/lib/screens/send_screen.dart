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

class SendScreen extends StatefulWidget {
  const SendScreen({super.key, this.phone});

  final String? phone;

  @override
  State<SendScreen> createState() => _SendScreenState();
}

class _SendScreenState extends State<SendScreen> {
  final _phone = TextEditingController();
  final _amount = TextEditingController();
  Person? _person;
  String _lookupError = '';

  @override
  void initState() {
    super.initState();
    _phone.text = widget.phone ?? '';
    if (widget.phone != null) _lookUp();
  }

  @override
  void dispose() {
    _phone.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _lookUp() async {
    final phone = cleanPhone(_phone.text);
    setState(() {
      _person = null;
      _lookupError = '';
    });
    final services = AppScope.read(context);
    if (!isPhone(phone, services.wallet.profile?.phone)) return;
    try {
      final person = await services.api.lookup(phone);
      // an old answer must not name a new number
      if (mounted && cleanPhone(_phone.text) == phone) setState(() => _person = person);
    } on ApiException catch (e) {
      if (mounted && cleanPhone(_phone.text) == phone) setState(() => _lookupError = e.message);
    }
  }

  Future<void> _send(Person person, int amount) async {
    final services = AppScope.read(context);
    final navigator = Navigator.of(context);
    Receipt? receipt;
    final isSent = await askPinThen(
      context,
      title: 'Confirm transfer',
      button: 'Send ${formatEgp(amount)}',
      rows: paymentRows(amount, to: person.name),
      action: () async => receipt = await services.api.send(person.phone, amount),
    );
    if (!isSent) return;
    services.wallet.refreshAll();
    navigator.pushReplacement(MaterialPageRoute(
      builder: (_) => ReceiptScreen(
        title: 'Money sent',
        rows: receiptRows(receipt!, amountLabel: 'Amount', to: person.name),
        extra: person.relation == 'none' ? _AddFriend(phone: person.phone) : null,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final myPhone = AppScope.of(context).wallet.profile?.phone;
    final phone = cleanPhone(_phone.text);
    final money = readMoney(_amount.text);
    final person = _person;
    final isReady = person != null && money.piastres != null;
    final wrongPhone = phoneError(phone, myPhone);
    return SahlPage(
      title: 'Send money',
      children: [
        LabeledField(
          label: 'Phone number',
          controller: _phone,
          hint: '01000000000',
          keyboard: TextInputType.phone,
          maxLength: 16,
          error: wrongPhone.isEmpty ? _lookupError : wrongPhone,
          onChanged: (_) => _lookUp(),
        ),
        if (person != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(
              children: [
                Avatar(name: person.name),
                const SizedBox(width: 12),
                Expanded(child: Text(person.name, style: sans(15, 20, 600))),
              ],
            ),
          ),
        const SizedBox(height: 16),
        AmountField(controller: _amount, error: money.error, onChanged: (_) => setState(() {})),
        const SizedBox(height: 16),
        ...feeRows(money.piastres),
        const SizedBox(height: 24),
        AppButton(
          'Send money',
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady
              ? () => _send(person, money.piastres!)
              : () => AppScope.read(context).toast('Enter a phone number and an amount first.'),
        ),
      ],
    );
  }
}

class _AddFriend extends StatefulWidget {
  const _AddFriend({required this.phone});

  final String phone;

  @override
  State<_AddFriend> createState() => _AddFriendState();
}

class _AddFriendState extends State<_AddFriend> with ActionRunner {
  bool _isAdded = false;

  Future<void> _add() => run(() async {
        final services = AppScope.read(context);
        await services.api.addFriend(widget.phone);
        services.wallet.refreshAll();
        if (mounted) setState(() => _isAdded = true);
      });

  @override
  Widget build(BuildContext context) => _isAdded
      ? Text('Friend request sent', textAlign: TextAlign.center, style: sans(14, 20, 500))
      : Column(
          children: [
            AppButton('Add friend', look: ButtonLook.quiet, isBusy: isBusy, onPressed: _add),
            ErrorText(error),
          ],
        );
}
