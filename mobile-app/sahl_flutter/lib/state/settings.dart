import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

class Settings extends ChangeNotifier {
  Settings(this._preferences);

  static const _darkKey = 'sahl-dark';
  final SharedPreferences _preferences;

  bool get isDark => _preferences.getBool(_darkKey) ?? false;

  Future<void> setDark(bool value) async {
    final saved = _preferences.setBool(_darkKey, value);
    notifyListeners();
    await saved;
  }
}
