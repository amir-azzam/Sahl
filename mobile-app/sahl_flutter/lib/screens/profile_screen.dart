import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/icons.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';
import 'kyc_screen.dart';

const _idStatus = {
  'unverified': 'Not uploaded',
  'pending': 'In review',
  'approved': 'Approved',
  'rejected': 'Rejected',
};

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  Future<void> _logOut(BuildContext context) async {
    final services = AppScope.read(context);
    try {
      await services.api.logout();
    } on ApiException {
      // the phone forgets the token even when the server can't be told
    }
    await services.session.end();
  }

  Future<void> _delete(BuildContext context) async {
    final services = AppScope.read(context);
    final isSure = await confirmAction(context,
        title: 'Delete account?',
        text: 'You can only delete an empty wallet. This can’t be undone.',
        button: 'Continue',
        isDanger: true);
    if (!isSure || !context.mounted) return;
    final isDone = await askPin(context,
        title: 'Delete account', button: 'Delete account', onPin: services.api.deleteAccount);
    if (isDone) await services.session.end('Your account was deleted.');
  }

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final profile = services.wallet.profile;
    if (profile == null) return const Scaffold();
    final isDark = services.settings.isDark;
    return SahlPage(
      title: 'Profile',
      children: [
        Text(profile.name, style: sans(19, 28, 600)),
        Text(phoneText(profile.phone), style: mono(14, 20)),
        const SizedBox(height: 16),
        ListRow(
          leading: const SahlIcon('id'),
          title: 'National ID',
          subtitle: profile.kycPaused ? 'Account paused' : (_idStatus[profile.kycStatus] ?? profile.kycStatus),
          end: const SahlIcon('next'),
          onTap: () => openPage(context, const KycScreen()),
        ),
        ListRow(
          leading: const SahlIcon('phone'),
          title: 'Mobile credit',
          end: MoneyText(profile.credit),
          onTap: services.privacy.isHidden ? () => showMoney(context) : null,
        ),
        MergeSemantics(
          child: ListRow(
            leading: SahlIcon(isDark ? 'moon' : 'sun'),
            title: 'Dark theme',
            onTap: () => services.settings.setDark(!isDark),
            end: Switch(value: isDark, onChanged: services.settings.setDark),
          ),
        ),
        ListRow(
          leading: const SahlIcon('lock'),
          title: 'Change PIN',
          end: const SahlIcon('next'),
          onTap: () => showSheet<void>(context, 'Change PIN', const _PinChange()),
        ),
        const SizedBox(height: 24),
        AppButton('Log out', look: ButtonLook.quiet, onPressed: () => _logOut(context)),
        const SizedBox(height: 24),
        Center(
          child: TextLink('Delete account',
              color: Theme.of(context).colorScheme.error, onPressed: () => _delete(context)),
        ),
      ],
    );
  }
}

class _PinChange extends StatefulWidget {
  const _PinChange();

  @override
  State<_PinChange> createState() => _PinChangeState();
}

class _PinChangeState extends State<_PinChange> with ActionRunner {
  final _old = TextEditingController();
  final _new = TextEditingController();
  final _again = TextEditingController();

  @override
  void dispose() {
    _old.dispose();
    _new.dispose();
    _again.dispose();
    super.dispose();
  }

  Future<void> _change() => run(() async {
        final services = AppScope.read(context);
        await services.api.changePin(_old.text, _new.text);
        services.toast('PIN changed');
        if (mounted) Navigator.pop(context);
      });

  @override
  Widget build(BuildContext context) {
    final isDifferent = _again.text.length == 4 && _again.text != _new.text;
    final isReady = _old.text.length == 4 && _new.text.length == 4 && _again.text == _new.text;
    void changed(String _) => setState(() => error = '');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PinField(label: 'Current PIN', controller: _old, onChanged: changed),
        const SizedBox(height: 12),
        PinField(label: 'New PIN', controller: _new, onChanged: changed),
        const SizedBox(height: 12),
        PinField(
          label: 'New PIN again',
          controller: _again,
          error: isDifferent ? 'The two PINs are different.' : null,
          onChanged: changed,
        ),
        ErrorText(error),
        const SizedBox(height: 24),
        AppButton(
          'Change PIN',
          isBusy: isBusy,
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady ? _change : () => setState(() => error = 'Fill in all three PINs.'),
        ),
      ],
    );
  }
}
