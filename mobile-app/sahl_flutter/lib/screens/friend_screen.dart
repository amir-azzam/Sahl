import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/request_tile.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';
import 'send_screen.dart';

class FriendScreen extends StatefulWidget {
  const FriendScreen({super.key, required this.id});

  final int id;

  @override
  State<FriendScreen> createState() => _FriendScreenState();
}

class _FriendScreenState extends State<FriendScreen> with ActionRunner {
  FriendPage? _page;
  String _loadError = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final page = await AppScope.read(context).api.friendPage(widget.id);
      if (mounted) {
        setState(() {
          _page = page;
          _loadError = '';
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _loadError = e.message);
    }
  }

  Future<void> _ask(Person person) async {
    final services = AppScope.read(context);
    final isSent = await showSheet<bool>(context, 'Ask for money', _AskForm(person: person));
    if (isSent != true) return;
    services.toast('Request sent');
    services.wallet.refreshAll();
    if (mounted) await _load();
  }

  Future<void> _leave(Person person, String action, String title, String text) async {
    final isSure = await confirmAction(context, title: title, text: text, button: title, isDanger: true);
    if (!isSure || !mounted) return;
    await run(() async {
      final services = AppScope.read(context);
      services.toast(await services.api.friendAction(person.id, action));
      services.wallet.refreshAll();
      if (mounted) Navigator.pop(context);
    });
  }

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final isLimited = services.wallet.profile?.isLimited ?? true;
    final page = _page;
    if (page == null) {
      return SahlPage(title: 'Friend', children: [LoadMessage(error: _loadError, onRetry: _load)]);
    }
    final person = page.person;
    final history = <(DateTime, Widget)>[
      for (final payment in page.payments)
        (
          payment.time,
          ListRow(
            title: payment.isReceived ? 'Received' : 'Sent',
            subtitle: dateAndTime(payment.time),
            end: MoneyText(payment.isReceived ? payment.amount : -payment.amount, isSigned: true),
            onTap: services.privacy.isHidden ? () => showMoney(context) : null,
          ),
        ),
      for (final request in page.requests)
        (request.time, RequestTile(key: ValueKey(request.id), request: request, onChanged: _load)),
    ]..sort((a, b) => b.$1.compareTo(a.$1));

    return SahlPage(
      title: person.name,
      children: [
        Text(phoneText(person.phone), style: mono(14, 20)),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(
              child: AppButton(
                'Send money',
                icon: isLimited ? 'lock' : null,
                onPressed: isLimited ? null : () => openPage(context, SendScreen(phone: person.phone)),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: AppButton(
                'Ask for money',
                look: ButtonLook.quiet,
                icon: isLimited ? 'lock' : null,
                onPressed: isLimited ? null : () => _ask(person),
              ),
            ),
          ],
        ),
        ErrorText(error.isEmpty ? _loadError : error),
        if (history.isNotEmpty)
          SectionTitle('Between you',
              end: PillButton(services.privacy.isHidden ? 'Show' : 'Hide',
                  icon: services.privacy.isHidden ? 'eye' : 'hide', onPressed: () => toggleMoney(context)))
        else
          Padding(
            padding: const EdgeInsets.only(top: 24),
            child: Text('Money you send or ask ${person.name} for will appear here.', style: sans(14, 20)),
          ),
        for (final (_, row) in history) row,
        const SizedBox(height: 32),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          children: [
            TextLink('Remove friend',
                onPressed: () => _leave(person, 'remove', 'Remove friend',
                    'Waiting money requests between you are cancelled.')),
            TextLink('Block',
                color: Theme.of(context).colorScheme.error,
                onPressed: () => _leave(person, 'block', 'Block',
                    '${person.name} can no longer send you money or requests.')),
          ],
        ),
      ],
    );
  }
}

class _AskForm extends StatefulWidget {
  const _AskForm({required this.person});

  final Person person;

  @override
  State<_AskForm> createState() => _AskFormState();
}

class _AskFormState extends State<_AskForm> with ActionRunner {
  final _amount = TextEditingController();
  final _note = TextEditingController();

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _send(int amount) => run(() async {
        await AppScope.read(context).api.askForMoney(widget.person.phone, amount, _note.text.trim());
        if (mounted) Navigator.pop(context, true);
      });

  @override
  Widget build(BuildContext context) {
    final money = readMoney(_amount.text);
    final amount = money.piastres;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AmountField(controller: _amount, error: money.error, onChanged: (_) => setState(() => error = '')),
        const SizedBox(height: 16),
        LabeledField(label: 'Note (optional)', controller: _note, maxLength: 60),
        ErrorText(error),
        const SizedBox(height: 24),
        AppButton(
          'Send request',
          isBusy: isBusy,
          look: amount == null ? ButtonLook.idle : ButtonLook.filled,
          onPressed: amount == null ? () => setState(() => error = 'Enter an amount first.') : () => _send(amount),
        ),
      ],
    );
  }
}
