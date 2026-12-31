import 'package:material_ui/material_ui.dart';

import '../state/app_scope.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/ui.dart';
import 'welcome_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with ActionRunner {
  final _phone = TextEditingController();
  final _pin = TextEditingController();

  @override
  void dispose() {
    _phone.dispose();
    _pin.dispose();
    super.dispose();
  }

  Future<void> _logIn() => run(() async {
        final services = AppScope.read(context);
        await services.session
            .start(await services.api.login(cleanPhone(_phone.text), _pin.text));
      });

  @override
  Widget build(BuildContext context) {
    final phone = cleanPhone(_phone.text);
    final isReady = isPhone(phone) && _pin.text.length == 4;
    return SahlPage(
      title: 'Log in',
      actions: const [ServerButton(), SizedBox(width: 8)],
      children: [
        LabeledField(
          label: 'Phone number',
          controller: _phone,
          hint: '01000000000',
          keyboard: TextInputType.phone,
          maxLength: 16,
          error: phoneError(phone),
          onChanged: (_) => setState(() => error = ''),
        ),
        const SizedBox(height: 16),
        PinField(controller: _pin, onChanged: (_) => setState(() => error = '')),
        ErrorText(error),
        const SizedBox(height: 24),
        AppButton(
          'Log in',
          isBusy: isBusy,
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady
              ? _logIn
              : () => setState(() => error = 'Enter your phone number and 4-digit PIN.'),
        ),
      ],
    );
  }
}
