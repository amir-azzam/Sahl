import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api.dart';
import '../api/api_client.dart';
import 'payment_lock.dart';
import 'privacy.dart';
import 'session.dart';
import 'settings.dart';
import 'wallet.dart';

typedef PickPhoto = Future<Uint8List?> Function(ImageSource source);

Future<Uint8List?> _pickFromDevice(ImageSource source) async {
  // smaller than the camera's own size, so a photo stays under the 5 MB limit
  final file = await ImagePicker().pickImage(source: source, maxWidth: 2000, imageQuality: 90);
  return file?.readAsBytes();
}

/// Everything that lives as long as the app.
class Services {
  Services({
    required SharedPreferences preferences,
    required TokenStore tokens,
    http.Client? client,
    this.pickPhoto = _pickFromDevice,
  })  : session = Session(preferences, tokens),
        settings = Settings(preferences) {
    api = Api(ApiClient(
      baseUrl: () => session.server,
      token: () => session.token,
      onUnauthorized: () => session.end(sessionEndedText),
      client: client,
    ));
    wallet = WalletState(api, onMessage: toast);
    session.addListener(_followSession);
  }

  final Session session;
  final Settings settings;
  final PickPhoto pickPhoto;
  final privacy = Privacy();
  final payments = PaymentLock();
  final navigator = GlobalKey<NavigatorState>();
  final messenger = GlobalKey<ScaffoldMessengerState>();
  late final Api api;
  late final WalletState wallet;
  String? _token;

  Future<void> load() async {
    await session.load();
    _token = session.token;
    if (session.isLoggedIn) wallet.refreshAll();
  }

  void toast(String text) {
    messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  void _followSession() {
    if (session.token == _token) return;
    _token = session.token;
    wallet.clear();
    privacy.hideAll();
    navigator.currentState?.popUntil((route) => route.isFirst);
    if (session.isLoggedIn) wallet.refreshAll();
  }

  void dispose() {
    session.removeListener(_followSession);
    wallet.dispose();
    privacy.dispose();
    payments.dispose();
  }
}

class AppScope extends InheritedNotifier<Listenable> {
  AppScope({super.key, required this.services, required super.child})
      : super(
            notifier: Listenable.merge(
                [services.session, services.settings, services.wallet, services.privacy]));

  final Services services;

  static Services of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AppScope>()!.services;

  /// For button actions, which must not rebuild with every change.
  static Services read(BuildContext context) =>
      context.getInheritedWidgetOfExactType<AppScope>()!.services;
}
