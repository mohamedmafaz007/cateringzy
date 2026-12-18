import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/cateringzy_logo.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/primary_button.dart';
import '../providers/auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  final String role; // OWNER | WORKER
  final bool sessionExpired;

  const LoginScreen({
    super.key,
    required this.role,
    this.sessionExpired = false,
  });

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _mobileCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _obscurePassword = true;

  bool get _isOwner => widget.role.toUpperCase() == 'OWNER';

  @override
  void dispose() {
    _mobileCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();

    final ok = await ref.read(authProvider.notifier).login(
          mobileNumber: _mobileCtrl.text.trim(),
          password: _passwordCtrl.text,
          expectedRole: _isOwner ? 'OWNER' : 'WORKER',
        );

    if (!mounted) return;
    if (!ok) {
      final err = ref.read(authProvider).errorMessage ??
          context.tr('Login failed', 'உள்நுழைவு தோல்வியடைந்தது');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(err), backgroundColor: AppColors.error),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _isOwner
              ? context.tr('Owner Sign In', 'உரிமையாளர் உள்நுழைவு')
              : context.tr('Worker Sign In', 'பணியாளர் உள்நுழைவு'),
        ),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: Center(child: LanguageSwitcherPill()),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (widget.sessionExpired) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: AppColors.warningLight,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: AppColors.warning.withValues(alpha: 0.35),
                      ),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.info_outline_rounded,
                            color: AppColors.warning, size: 20),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            context.tr(
                              'Your session has expired. Please sign in again to continue.',
                              'உங்கள் அமர்வு காலாவதியானது. தொடர மீண்டும் உள்நுழையவும்.',
                            ),
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textDark,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
                // Pictured Portal Header Card
                Container(
                  constraints: const BoxConstraints(minHeight: 156),
                  decoration: BoxDecoration(
                    color: _isOwner ? AppColors.emeraldFeature : AppColors.indigoHero,
                    borderRadius: BorderRadius.circular(22),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    children: [
                      Positioned.fill(
                        child: Image.asset(
                          _isOwner ? AppImages.heroWeddingBanquet : AppImages.heroChefBanner,
                          fit: BoxFit.cover,
                          alignment: Alignment.centerRight,
                        ),
                      ),
                      Positioned.fill(
                        child: Container(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.centerLeft,
                              end: Alignment.centerRight,
                              stops: const [0.0, 0.62, 1.0],
                              colors: [
                                _isOwner ? AppColors.emeraldFeature : AppColors.indigoHero,
                                (_isOwner ? AppColors.emeraldFeature : AppColors.indigoHero)
                                    .withValues(alpha: 0.90),
                                Colors.transparent,
                              ],
                            ),
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.all(18),
                        child: Row(
                          children: [
                            Expanded(
                              flex: 7,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const CateringzyLogo(size: 44),
                                  const SizedBox(height: 10),
                                  Text(
                                    _isOwner
                                        ? context.tr(
                                            'Catering Owner Portal',
                                            'கேட்டரிங் உரிமையாளர் பகுதி',
                                          )
                                        : context.tr(
                                            'Catering Worker Portal',
                                            'கேட்டரிங் பணியாளர் பகுதி',
                                          ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 17.5,
                                      fontWeight: FontWeight.w800,
                                      color: AppColors.white,
                                      letterSpacing: -0.3,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    _isOwner
                                        ? context.tr(
                                            'Manage events, applicants & attendance.',
                                            'நிகழ்வுகள், விண்ணப்பங்கள் மற்றும் வருகையை நிர்வகிக்கவும்.',
                                          )
                                        : context.tr(
                                            'Discover shifts & track confirmed work.',
                                            'பணிகளைக் கண்டறிந்து உறுதிப்படுத்திய வேலைகளைக் கண்காணிக்கவும்.',
                                          ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: AppColors.white.withValues(alpha: 0.86),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const Spacer(flex: 3),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        AppTextField(
                          controller: _mobileCtrl,
                          label: context.tr('Mobile Number', 'மொபைல் எண்'),
                          hint: '+919876543210',
                          prefixIcon: Icons.phone_android_rounded,
                          keyboardType: TextInputType.phone,
                          validator: (v) => AppValidators.mobileTr(context, v),
                          textInputAction: TextInputAction.next,
                        ),
                        const SizedBox(height: 16),
                        AppTextField(
                          controller: _passwordCtrl,
                          label: context.tr('Password', 'கடவுச்சொல்'),
                          prefixIcon: Icons.lock_outline_rounded,
                          obscureText: _obscurePassword,
                          validator: (v) => AppValidators.passwordTr(context, v),
                          suffixIcon: IconButton(
                            icon: Icon(
                              _obscurePassword
                                  ? Icons.visibility_off_outlined
                                  : Icons.visibility_outlined,
                            ),
                            onPressed: () =>
                                setState(() => _obscurePassword = !_obscurePassword),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: () => context.push('/forgot-password'),
                            child: Text(
                              context.tr('Forgot Password?', 'கடவுச்சொல் மறந்ததா?'),
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        PrimaryButton(
                          label: _isOwner
                              ? context.tr('Sign In as Owner', 'உரிமையாளராக உள்நுழைக')
                              : context.tr('Sign In as Worker', 'பணியாளராக உள்நுழைக'),
                          isLoading: authState.isBusy,
                          onPressed: _submit,
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                Wrap(
                  alignment: WrapAlignment.center,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      context.tr("Don't have an account? ", 'கணக்கு இல்லையா? '),
                      style: const TextStyle(color: AppColors.textMuted),
                    ),
                    TextButton(
                      onPressed: () => context.pushReplacement(
                        _isOwner ? '/register/owner' : '/register/worker',
                      ),
                      child: Text(context.tr('Register Now', 'இப்போது பதிவு செய்க')),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
