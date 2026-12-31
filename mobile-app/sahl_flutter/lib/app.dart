import 'package:material_ui/material_ui.dart';

import 'screens/tabs_screen.dart';
import 'screens/welcome_screen.dart';
import 'state/app_scope.dart';
import 'theme/theme.dart';

class SahlApp extends StatefulWidget {
  const SahlApp({super.key, required this.services});

  final Services services;

  @override
  State<SahlApp> createState() => _SahlAppState();
}

class _SahlAppState extends State<SahlApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Money and card details leave the screen with the app. Pages stay, so a
  // customer can read the SMS code and come back to the same ATM request.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final services = widget.services;
    if (state == AppLifecycleState.resumed) {
      services.wallet.isForeground = true;
      return;
    }
    services.privacy.hideAll();
    if (state != AppLifecycleState.inactive) services.wallet.isForeground = false;
  }

  @override
  Widget build(BuildContext context) {
    final services = widget.services;
    return AppScope(
      services: services,
      child: ListenableBuilder(
        listenable: services.settings,
        builder: (context, _) => MaterialApp(
          title: 'Sahl',
          debugShowCheckedModeBanner: false,
          navigatorKey: services.navigator,
          scaffoldMessengerKey: services.messenger,
          theme: sahlTheme(services.settings.isDark ? Brightness.dark : Brightness.light),
          themeAnimationDuration: Duration.zero,
          home: Builder(
            builder: (context) => AppScope.of(context).session.isLoggedIn
                ? const TabsScreen()
                : const WelcomeScreen(),
          ),
        ),
      ),
    );
  }
}
