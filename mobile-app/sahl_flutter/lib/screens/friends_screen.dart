import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/request_tile.dart';
import '../widgets/ui.dart';
import 'friend_screen.dart';
import 'home_screen.dart';
import 'tabs_screen.dart';

class FriendsScreen extends StatefulWidget {
  const FriendsScreen({super.key});

  @override
  State<FriendsScreen> createState() => _FriendsScreenState();
}

class _FriendsScreenState extends State<FriendsScreen> with ActionRunner {
  final _phone = TextEditingController();
  Person? _found;
  String _lookupError = '';

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _lookUp() async {
    final phone = cleanPhone(_phone.text);
    setState(() {
      _found = null;
      _lookupError = '';
      error = '';
    });
    final services = AppScope.read(context);
    if (!isPhone(phone, services.wallet.profile?.phone)) return;
    try {
      final person = await services.api.lookup(phone);
      if (mounted && cleanPhone(_phone.text) == phone) setState(() => _found = person);
    } on ApiException catch (e) {
      if (mounted && cleanPhone(_phone.text) == phone) setState(() => _lookupError = e.message);
    }
  }

  Future<void> _add(Person person) => run(() async {
        final services = AppScope.read(context);
        await services.api.addFriend(person.phone);
        services.toast('Friend request sent');
        _phone.clear();
        if (mounted) setState(() => _found = null);
        await services.wallet.refreshAll();
      });

  Future<void> _act(Person person, String action) => run(() async {
        final services = AppScope.read(context);
        services.toast(await services.api.friendAction(person.id, action));
        await services.wallet.refreshAll();
      });

  Widget _person(Person person, List<Widget> actions, {VoidCallback? onTap}) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListRow(
            leading: Avatar(name: person.name),
            title: person.name,
            subtitle: phoneText(person.phone),
            isMonoSubtitle: true,
            onTap: onTap,
          ),
          if (actions.isNotEmpty) Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 8, children: actions),
        ],
      );

  Widget _button(String label, VoidCallback onPressed) =>
      AppButton(label, isWide: false, height: 44, look: ButtonLook.quiet, onPressed: isBusy ? null : onPressed);

  @override
  Widget build(BuildContext context) {
    final wallet = AppScope.of(context).wallet;
    final lists = wallet.friends;
    final found = _found;
    final waiting = wallet.requests.where((r) => r.isWaiting);
    final wrongPhone = phoneError(cleanPhone(_phone.text), wallet.profile?.phone);
    return RefreshIndicator(
      onRefresh: wallet.refreshAll,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const TabHeader(title: 'Friends'),
            LabeledField(
              label: 'Add by phone number',
              controller: _phone,
              hint: '01000000000',
              keyboard: TextInputType.phone,
              maxLength: 16,
              error: wrongPhone.isEmpty ? _lookupError : wrongPhone,
              onChanged: (_) => _lookUp(),
            ),
            if (found != null)
              _person(found, [
                if (found.relation == 'none' || found.relation == 'received')
                  _button('Add friend', () => _add(found))
                else
                  Text(
                    const {'friend': 'Already your friend', 'sent': 'Request sent', 'blocked': 'You blocked them'}[
                            found.relation] ??
                        '',
                    style: sans(13, 20),
                  ),
              ]),
            ErrorText(error),
            Align(
              alignment: Alignment.centerLeft,
              child: TextLink('My number',
                  padding: const EdgeInsets.only(right: 8), onPressed: () => showReceiveSheet(context)),
            ),
            if (!wallet.isLoaded)
              LoadMessage(error: wallet.error, onRetry: wallet.refreshAll)
            else ...[
              if (lists.received.isNotEmpty) const SectionTitle('Friend requests'),
              for (final person in lists.received)
                _person(person, [
                  _button('Accept', () => _act(person, 'accept')),
                  _button('Ignore', () => _act(person, 'decline')),
                ]),
              if (waiting.isNotEmpty) const SectionTitle('Money requests'),
              for (final request in waiting) RequestTile(key: ValueKey(request.id), request: request),
              // the page is already called Friends, so an empty list needs no second heading
              if (lists.friends.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: Text('Friends you add can send you money requests.', style: sans(14, 20)),
                )
              else
                const SectionTitle('Friends'),
              for (final person in lists.friends)
                _person(person, const [], onTap: () => openPage(context, FriendScreen(id: person.id))),
              if (lists.sent.isNotEmpty) const SectionTitle('Sent requests'),
              for (final person in lists.sent)
                _person(person, [_button('Cancel request', () => _act(person, 'cancel'))]),
              if (lists.blocked.isNotEmpty) const SectionTitle('Blocked'),
              for (final person in lists.blocked)
                _person(person, [_button('Unblock', () => _act(person, 'unblock'))]),
            ],
          ],
        ),
      ),
    );
  }
}
