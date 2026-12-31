import 'package:material_ui/material_ui.dart';

import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../widgets/buttons.dart';
import '../widgets/icons.dart';
import '../widgets/ui.dart';
import '../widgets/wordmark.dart';
import 'card_screen.dart';
import 'friends_screen.dart';
import 'history_screen.dart';
import 'home_screen.dart';
import 'profile_screen.dart';

const _tabs = [('Home', 'home'), ('Card', 'card'), ('Friends', 'friends'), ('History', 'history')];

class TabsScreen extends StatefulWidget {
  const TabsScreen({super.key});

  @override
  State<TabsScreen> createState() => _TabsScreenState();
}

class _TabsScreenState extends State<TabsScreen> {
  int _index = 0;

  void _open(int index) {
    if (index == _index) return;
    final services = AppScope.read(context);
    services.privacy.hideSecrets();
    setState(() => _index = index);
    services.wallet.refreshAll();
  }

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final wallet = AppScope.of(context).wallet;
    // the Card page still opens, because an old card shows its purchases there
    final isCardLocked = (wallet.profile?.isLimited ?? false) && !(wallet.card?.isLive ?? false);
    return PopScope(
      canPop: _index == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _open(0);
      },
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: switch (_index) {
            0 => HomeScreen(onHistory: () => _open(3)),
            1 => const CardScreen(),
            2 => const FriendsScreen(),
            _ => const HistoryScreen(),
          },
        ),
        bottomNavigationBar: Container(
          decoration: BoxDecoration(color: c.page, border: Border(top: BorderSide(color: c.line))),
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 6, 8, 6),
              child: Row(
                children: [
                  for (final (index, tab) in _tabs.indexed)
                    Expanded(
                      child: Semantics(
                        selected: index == _index,
                        button: true,
                        hint: index == 1 && isCardLocked ? 'Locked' : null,
                        child: InkWell(
                          key: ValueKey('tab-${tab.$2}'),
                          onTap: () => _open(index),
                          borderRadius: BorderRadius.circular(12),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 48),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                SahlIcon(index == 1 && isCardLocked ? 'lock' : tab.$2,
                                    key: index == 1 && isCardLocked ? const ValueKey('card-locked') : null,
                                    size: 22,
                                    color: index == _index ? c.ink : c.muted,
                                    isFilled: index == _index),
                                FittedBox(
                                  fit: BoxFit.scaleDown,
                                  child: Text(tab.$1,
                                      style: sans(12, 16, 500, index == _index ? c.ink : c.muted)),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The top line of a tab: the wordmark or the title, the theme and the profile.
class TabHeader extends StatelessWidget {
  const TabHeader({super.key, this.title});

  final String? title;

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final isDark = services.settings.isDark;
    final name = services.wallet.profile?.name ?? '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Expanded(
            child: Align(
              alignment: Alignment.centerLeft,
              child: title == null
                  ? const Wordmark()
                  : FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Semantics(
                          header: true,
                          child: Text(title!, style: Theme.of(context).textTheme.headlineSmall)),
                    ),
            ),
          ),
          RoundIconButton(isDark ? 'sun' : 'moon',
              label: isDark ? 'Use light theme' : 'Use dark theme',
              onPressed: () => services.settings.setDark(!isDark)),
          IconButton(
            tooltip: 'Profile',
            // the picture, not its touch area, ends on the page margin
            padding: EdgeInsets.zero,
            alignment: Alignment.centerRight,
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: () => openPage(context, const ProfileScreen()),
            icon: Avatar(name: name),
          ),
        ],
      ),
    );
  }
}
