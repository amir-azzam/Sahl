import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'state/app_scope.dart';
import 'state/session.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final services = Services(
    preferences: await SharedPreferences.getInstance(),
    tokens: SecureTokenStore(),
  );
  await services.load();
  runApp(SahlApp(services: services));
}
