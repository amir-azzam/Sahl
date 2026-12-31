import 'package:material_ui/material_ui.dart';

import '../state/app_scope.dart';
import '../util/phone.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/ui.dart';
import 'kyc_screen.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> with ActionRunner {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _pin = TextEditingController();
  final _again = TextEditingController();

  @override
  void dispose() {
    for (final controller in [_name, _phone, _pin, _again]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _create() => run(() async {
        final services = AppScope.read(context);
        final phone = cleanPhone(_phone.text);
        await services.api.register(_name.text.trim(), phone, _pin.text);
        final token = await services.api.login(phone, _pin.text);
        await services.session.start(token);
        // the session change closed this page, so the next one opens from the root
        services.navigator.currentState?.push(MaterialPageRoute(builder: (_) => const KycScreen()));
      });

  @override
  Widget build(BuildContext context) {
    final phone = cleanPhone(_phone.text);
    final isDifferent = _again.text.length == 4 && _again.text != _pin.text;
    final isReady = _name.text.trim().isNotEmpty &&
        isPhone(phone) &&
        _pin.text.length == 4 &&
        _again.text == _pin.text;
    void changed(String _) => setState(() => error = '');
    return SahlPage(
      title: 'Create account',
      children: [
        LabeledField(label: 'Name', controller: _name, maxLength: 100, onChanged: changed),
        const SizedBox(height: 16),
        LabeledField(
          label: 'Phone number',
          controller: _phone,
          hint: '01000000000',
          keyboard: TextInputType.phone,
          maxLength: 16,
          error: phoneError(phone),
          onChanged: changed,
        ),
        const SizedBox(height: 16),
        PinField(label: 'New PIN', controller: _pin, onChanged: changed),
        const SizedBox(height: 16),
        PinField(
          label: 'PIN again',
          controller: _again,
          error: isDifferent ? 'The two PINs are different.' : null,
          onChanged: changed,
        ),
        ErrorText(error),
        const SizedBox(height: 24),
        AppButton(
          'Create account',
          isBusy: isBusy,
          look: isReady ? ButtonLook.filled : ButtonLook.idle,
          onPressed: isReady
              ? _create
              : () => setState(() => error = 'Fill in your name, phone number and both PINs.'),
        ),
      ],
    );
  }
}
