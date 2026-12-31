import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

const defaultServer = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:8000');

abstract class TokenStore {
  Future<String?> read();
  Future<void> write(String? token);
}

class SecureTokenStore implements TokenStore {
  static const _key = 'sahl-token';
  final _storage = const FlutterSecureStorage();

  @override
  Future<String?> read() => _storage.read(key: _key);

  @override
  Future<void> write(String? token) =>
      token == null ? _storage.delete(key: _key) : _storage.write(key: _key, value: token);
}

class MemoryTokenStore implements TokenStore {
  MemoryTokenStore([this.token]);

  String? token;

  @override
  Future<String?> read() async => token;

  @override
  Future<void> write(String? value) async => token = value;
}

/// The login token and the server address.
class Session extends ChangeNotifier {
  Session(this._preferences, this._store);

  static const _serverKey = 'sahl-server';
  final SharedPreferences _preferences;
  final TokenStore _store;

  String? token;
  String message = ''; // why the last session ended

  String get server => _preferences.getString(_serverKey) ?? defaultServer;
  bool get isLoggedIn => token != null;

  Future<void> load() async => token = await _store.read();

  Future<void> start(String newToken) async {
    await _store.write(newToken);
    token = newToken;
    message = '';
    notifyListeners();
  }

  Future<void> end([String reason = '']) async {
    token = null;
    message = reason;
    notifyListeners();
    await _store.write(null);
  }

  /// A token belongs to one server, so a new address logs out.
  Future<void> setServer(String address) async {
    final next = address.trim();
    if (next.isEmpty || next == server) return;
    await _preferences.setString(_serverKey, next);
    await end();
  }
}
