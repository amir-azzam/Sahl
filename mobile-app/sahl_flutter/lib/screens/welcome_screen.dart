import 'package:material_ui/material_ui.dart';

import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../widgets/buttons.dart';
import '../widgets/ui.dart';
import '../widgets/wordmark.dart';
import 'login_screen.dart';
import 'register_screen.dart';

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final message = AppScope.of(context).session.message;
    return Scaffold(
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Align(alignment: Alignment.centerRight, child: ServerButton()),
                    const Spacer(),
                    const Align(alignment: Alignment.centerLeft, child: Wordmark(height: 48)),
                    const Spacer(),
                    if (message.isNotEmpty) ...[ErrorText(message), const SizedBox(height: 16)],
                    AppButton('Log in', onPressed: () => openPage(context, const LoginScreen())),
                    const SizedBox(height: 12),
                    AppButton('Create account',
                        look: ButtonLook.quiet,
                        onPressed: () => openPage(context, const RegisterScreen())),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The server address, for a demo on another computer.
class ServerButton extends StatelessWidget {
  const ServerButton({super.key});

  @override
  Widget build(BuildContext context) => RoundIconButton(
        'settings',
        label: 'Server settings',
        onPressed: () => showDialog<void>(context: context, builder: (_) => const _ServerDialog()),
      );
}

class _ServerDialog extends StatefulWidget {
  const _ServerDialog();

  @override
  State<_ServerDialog> createState() => _ServerDialogState();
}

class _ServerDialogState extends State<_ServerDialog> {
  final _address = TextEditingController();
  String _error = '';

  @override
  void initState() {
    super.initState();
    _address.text = AppScope.read(context).session.server;
  }

  @override
  void dispose() {
    _address.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final uri = Uri.tryParse(_address.text.trim());
    if (uri == null || !uri.hasAuthority || !{'http', 'https'}.contains(uri.scheme)) {
      setState(() => _error = 'Write an address like http://10.0.2.2:8000');
      return;
    }
    await AppScope.read(context).session.setServer(_address.text);
    if (mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final ink = SahlColors.of(context).ink;
    return AlertDialog(
      scrollable: true,
      title: const Text('Server settings'),
      content: SizedBox(
        width: 320,
        child: LabeledField(
          label: 'Server address',
          controller: _address,
          keyboard: TextInputType.url,
          error: _error,
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('Back', style: sans(15, 24, 600, ink))),
        TextButton(onPressed: _save, child: Text('Save', style: sans(15, 24, 600, ink))),
      ],
    );
  }
}
