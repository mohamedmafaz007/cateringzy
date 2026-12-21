import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/repositories/auth_repository.dart';

class WhatsappVerificationResult {
  final String challengeId;
  final String sessionToken;
  final String phoneE164;

  const WhatsappVerificationResult({
    required this.challengeId,
    required this.sessionToken,
    required this.phoneE164,
  });
}

/// Unified verification card supporting Inbound WhatsApp ("Reverse OTP") via Meta's
/// Cloud API alongside independent SMS OTP verification fallback.
class MobileVerificationCard extends ConsumerStatefulWidget {
  final String purpose; // REGISTER | LOGIN | PASSWORD_RESET
  final String Function() getRawMobile;
  final String Function()? getCountryCode;
  final bool isVerified;
  final ValueChanged<WhatsappVerificationResult> onWhatsappVerified;
  final ValueChanged<String?> onSmsOtpVerified;
  final VoidCallback? onResetVerification;

  /// Optional test seam for launching the `wa.me` link without opening an external browser.
  static Future<bool> Function(Uri url)? debugOverrideUrlLauncher;

  const MobileVerificationCard({
    super.key,
    required this.purpose,
    required this.getRawMobile,
    this.getCountryCode,
    required this.isVerified,
    required this.onWhatsappVerified,
    required this.onSmsOtpVerified,
    this.onResetVerification,
  });

  @override
  ConsumerState<MobileVerificationCard> createState() =>
      _MobileVerificationCardState();
}

class _MobileVerificationCardState extends ConsumerState<MobileVerificationCard>
    with WidgetsBindingObserver {
  final _otpCtrl = TextEditingController();

  bool _whatsappEnabled = true;
  bool _startingWhatsapp = false;
  bool _sendingOtp = false;
  bool _verifyingOtp = false;
  bool _otpSent = false;
  bool _showSmsFallback = false;

  WhatsappChallengeStart? _activeChallenge;
  String? _statusHint;
  String? _whatsappError;
  int _secondsLeft = 0;
  bool _expired = false;

  Timer? _pollTimer;
  Timer? _countdownTimer;
  bool _pollingInFlight = false;
  String? _verifiedViaChannel; // 'whatsapp' | 'sms'

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkWhatsappAvailability();
  }

  Future<void> _checkWhatsappAvailability() async {
    try {
      final caps = await ref.read(authRepositoryProvider).getWhatsappCapabilities();
      if (!mounted) return;
      if (!caps.enabled) {
        setState(() {
          _whatsappEnabled = false;
          _showSmsFallback = true;
        });
      }
    } catch (_) {
      // Keep default UI visible on transient network errors or test fakes.
    }
  }

  @override
  void didUpdateWidget(covariant MobileVerificationCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isVerified && !widget.isVerified) {
      _stopTimers();
      _activeChallenge = null;
      _statusHint = null;
      _whatsappError = null;
      _otpSent = false;
      _otpCtrl.clear();
      _verifiedViaChannel = null;
      _expired = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        _activeChallenge != null &&
        !widget.isVerified &&
        !_expired) {
      // Immediately check status as soon as the user returns from WhatsApp.
      _pollStatusOnce();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _stopTimers();
    _otpCtrl.dispose();
    super.dispose();
  }

  void _stopTimers() {
    _pollTimer?.cancel();
    _pollTimer = null;
    _countdownTimer?.cancel();
    _countdownTimer = null;
  }

  String? _resolveValidatedE164() {
    final raw = widget.getRawMobile();
    final country = widget.getCountryCode?.call();
    return AppValidators.parsePhoneToE164(raw, isoCountryCode: country);
  }

  Future<void> _startWhatsappVerification() async {
    final country = widget.getCountryCode?.call();
    final mobileErr = AppValidators.mobileTr(
      context,
      widget.getRawMobile(),
      isoCountryCode: country,
    );
    if (mobileErr != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(mobileErr), backgroundColor: AppColors.error),
      );
      return;
    }

    final e164 = _resolveValidatedE164();
    if (e164 == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Select your country code and enter a valid phone number',
              'நாட்டுக் குறியீட்டைத் தேர்ந்தெடுத்து சரியான தொலைபேசி எண்ணை உள்ளிடவும்',
            ),
          ),
          backgroundColor: AppColors.error,
        ),
      );
      return;
    }

    _stopTimers();
    setState(() {
      _startingWhatsapp = true;
      _whatsappError = null;
      _statusHint = null;
      _expired = false;
    });

    try {
      final challenge =
          await ref.read(authRepositoryProvider).startWhatsappVerification(
                mobileNumber: e164,
                countryCode: country,
                purpose: widget.purpose,
                pendingSessionId: _activeChallenge?.pendingSessionId,
                consentAccepted: true,
              );
      if (!mounted) return;
      setState(() {
        _activeChallenge = challenge;
        _secondsLeft = challenge.expiresInSeconds;
        _showSmsFallback = false;
      });
      _startTimers(challenge.pollIntervalSeconds);
      await _openWhatsappUrl(challenge.url);
    } catch (e) {
      if (!mounted) return;
      final message = e.toString();
      final isDisabledOnServer =
          message.toLowerCase().contains('not enabled on this server');
      setState(() {
        if (isDisabledOnServer) {
          _whatsappEnabled = false;
          _whatsappError = null;
        } else {
          _whatsappError = message;
        }
        _showSmsFallback = true;
      });
    } finally {
      if (mounted) setState(() => _startingWhatsapp = false);
    }
  }

  Future<void> _openWhatsappUrl(String url) async {
    final uri = Uri.parse(url);
    final launcher = MobileVerificationCard.debugOverrideUrlLauncher;
    if (launcher != null) {
      await launcher(uri);
      return;
    }
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && mounted) {
      setState(() {
        _whatsappError = context.tr(
          'WhatsApp app could not be opened on this device. You can verify using SMS OTP below.',
          'இந்தச் சாதனத்தில் WhatsApp செயலியைத் திறக்க முடியவில்லை. கீழே SMS OTP மூலம் சரிபார்க்கலாம்.',
        );
        _showSmsFallback = true;
      });
    }
  }

  void _startTimers(int intervalSeconds) {
    _stopTimers();
    final pollSecs = intervalSeconds < 2 ? 3 : intervalSeconds;
    _pollTimer = Timer.periodic(Duration(seconds: pollSecs), (_) {
      _pollStatusOnce();
    });
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_secondsLeft <= 1) {
        _stopTimers();
        setState(() {
          _secondsLeft = 0;
          _expired = true;
        });
      } else {
        setState(() => _secondsLeft--);
      }
    });
  }

  Future<void> _pollStatusOnce() async {
    final challenge = _activeChallenge;
    if (challenge == null || _pollingInFlight || widget.isVerified) return;
    _pollingInFlight = true;
    try {
      final res =
          await ref.read(authRepositoryProvider).pollWhatsappVerificationStatus(
                challengeId: challenge.id,
                statusToken: challenge.statusToken,
              );
      if (!mounted) return;

      if (res.isVerified) {
        _stopTimers();
        setState(() {
          _statusHint = null;
          _whatsappError = null;
          _verifiedViaChannel = 'whatsapp';
        });
        widget.onWhatsappVerified(
          WhatsappVerificationResult(
            challengeId: challenge.id,
            sessionToken: challenge.sessionToken,
            phoneE164: challenge.phoneE164,
          ),
        );
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Mobile number verified via WhatsApp!',
                'WhatsApp மூலம் மொபைல் எண் சரிபார்க்கப்பட்டது!',
              ),
            ),
            backgroundColor: AppColors.success,
          ),
        );
      } else if (res.isExpired) {
        _stopTimers();
        setState(() {
          _expired = true;
          _secondsLeft = 0;
          _statusHint = res.hint;
        });
      } else {
        setState(() {
          _secondsLeft = res.expiresInSeconds;
          _statusHint = res.hint;
          if (res.hint == 'sender_hidden' || res.hint == 'sender_mismatch') {
            _showSmsFallback = true;
          }
        });
      }
    } catch (_) {
      // Keep polling on transient network blips until expiry deadline
    } finally {
      _pollingInFlight = false;
    }
  }

  Future<void> _sendSmsOtp() async {
    final country = widget.getCountryCode?.call();
    final mobileErr = AppValidators.mobileTr(
      context,
      widget.getRawMobile(),
      isoCountryCode: country,
    );
    if (mobileErr != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(mobileErr), backgroundColor: AppColors.error),
      );
      return;
    }

    final targetPhone = _resolveValidatedE164() ?? widget.getRawMobile().trim();
    setState(() {
      _sendingOtp = true;
      _showSmsFallback = true;
    });
    try {
      final res = await ref.read(authRepositoryProvider).sendOtp(
            mobileNumber: targetPhone,
            purpose: widget.purpose,
          );
      if (!mounted) return;
      setState(() => _otpSent = true);
      final devCode = res['devOtpPreview'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            devCode != null
                ? context.tr(
                    'OTP sent! Dev preview code: $devCode',
                    'OTP அனுப்பப்பட்டது! (சோதனை குறியீடு: $devCode)',
                  )
                : context.tr(
                    'OTP sent to $targetPhone',
                    '$targetPhone எண்ணுக்கு OTP அனுப்பப்பட்டது',
                  ),
          ),
          backgroundColor: AppColors.primaryGreen,
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _sendingOtp = false);
    }
  }

  Future<void> _verifySmsOtp() async {
    final code = _otpCtrl.text.trim();
    if (code.length != 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr('Please enter the 6-digit OTP', '6 இலக்க OTP ஐ உள்ளிடவும்'),
          ),
        ),
      );
      return;
    }
    final targetPhone = _resolveValidatedE164() ?? widget.getRawMobile().trim();
    setState(() => _verifyingOtp = true);
    try {
      final ok = await ref.read(authRepositoryProvider).verifyOtp(
            mobileNumber: targetPhone,
            purpose: widget.purpose,
            otp: code,
          );
      if (!mounted) return;
      if (ok) {
        _stopTimers();
        setState(() {
          _verifiedViaChannel = 'sms';
          _activeChallenge = null;
        });
        widget.onSmsOtpVerified(code);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Mobile number verified via SMS OTP!',
                'SMS OTP மூலம் மொபைல் எண் சரிபார்க்கப்பட்டது!',
              ),
            ),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _verifyingOtp = false);
    }
  }

  String _formatCountdown(int secs) {
    final m = (secs ~/ 60).toString().padLeft(2, '0');
    final s = (secs % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final verified = widget.isVerified;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: verified ? AppColors.successLight : AppColors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: verified ? AppColors.success : AppColors.border,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(
                verified ? Icons.verified_rounded : Icons.verified_user_outlined,
                color: verified ? AppColors.success : AppColors.primaryGreen,
                size: 20,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  verified
                      ? (_verifiedViaChannel == 'whatsapp'
                          ? context.tr(
                              'Mobile Number Verified via WhatsApp',
                              'WhatsApp மூலம் மொபைல் எண் சரிபார்க்கப்பட்டது',
                            )
                          : context.tr(
                              'Mobile Number Verified',
                              'மொபைல் எண் சரிபார்க்கப்பட்டது',
                            ))
                      : context.tr(
                          'Verify Mobile Number',
                          'மொபைல் எண்ணை சரிபார்க்கவும்',
                        ),
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: verified ? AppColors.success : AppColors.textDark,
                  ),
                ),
              ),
            ],
          ),
          if (!verified) ...[
            const SizedBox(height: 8),
            Text(
              _whatsappEnabled
                  ? context.tr(
                      'Recommended: Verify via WhatsApp by sending a one-time code to our official WhatsApp number (no outbound reply sent), or use SMS OTP.',
                      'பரிந்துரை: எங்கள் அதிகாரப்பூர்வ WhatsApp எண்ணுக்கு ஒருமுறை குறியீட்டை அனுப்பி சரிபார்க்கவும் அல்லது SMS OTP பயன்படுத்தவும்.',
                    )
                  : context.tr(
                      'Verify your mobile number using a 6-digit SMS OTP code below.',
                      'கீழே உள்ள 6 இலக்க SMS OTP மூலம் உங்கள் மொபைல் எண்ணை சரிபார்க்கவும்.',
                    ),
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.textMuted,
                height: 1.35,
              ),
            ),
            const SizedBox(height: 12),
            if (!_whatsappEnabled) ...[
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.surfaceVariant,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.info_outline_rounded,
                      size: 16,
                      color: AppColors.textMuted,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        context.tr(
                          'WhatsApp verification is unavailable on this server. Use SMS OTP below.',
                          'இந்தச் சேவையகத்தில் WhatsApp சரிபார்ப்பு இயக்கப்படவில்லை. கீழே SMS OTP பயன்படுத்தவும்.',
                        ),
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ] else if (_activeChallenge == null || _expired) ...[
              if (_expired)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.warningLight,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      context.tr(
                        'Previous WhatsApp verification link expired after 10 minutes. Generate a new link or use SMS OTP.',
                        'முந்தைய WhatsApp சரிபார்ப்பு இணைப்பு 10 நிமிடங்களில் காலாவதியாகிவிட்டது. புதிய இணைப்பை உருவாக்கவும் அல்லது SMS OTP பயன்படுத்தவும்.',
                      ),
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textDark,
                      ),
                    ),
                  ),
                ),
              PrimaryButton(
                label: context.tr(
                  'Verify via WhatsApp',
                  'WhatsApp மூலம் சரிபார்',
                ),
                outlined: true,
                isLoading: _startingWhatsapp,
                icon: Icons.chat_rounded,
                onPressed: _startWhatsappVerification,
              ),
            ] else ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.primaryGreenLight,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: AppColors.primaryGreen.withValues(alpha: 0.25),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            context.tr(
                              'Waiting for your WhatsApp message (${_formatCountdown(_secondsLeft)})',
                              'உங்கள் WhatsApp செய்திக்காக காத்திருக்கிறது (${_formatCountdown(_secondsLeft)})',
                            ),
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 13,
                              color: AppColors.primaryGreenDark,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      context.tr(
                        'Tap Send in WhatsApp for ${_activeChallenge!.phoneE164}, then return here. Status checks automatically every 3 seconds.',
                        '${_activeChallenge!.phoneE164} எண்ணிலிருந்து WhatsApp-ல் அனுப்பு (Send) என்பதைத் தட்டி திரும்பவும். 3 வினாடிகளுக்கு ஒருமுறை தானாக சரிபார்க்கப்படும்.',
                      ),
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textDark,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () =>
                              _openWhatsappUrl(_activeChallenge!.url),
                          icon: const Icon(Icons.open_in_new_rounded, size: 16),
                          label: Text(
                            context.tr(
                              'Open WhatsApp & Send',
                              'WhatsApp திறந்து அனுப்பு',
                            ),
                          ),
                        ),
                        TextButton(
                          onPressed: _pollStatusOnce,
                          child: Text(
                            context.tr('Check Status', 'நிலை சரிபார்'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
            if (_statusHint == 'sender_hidden') ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.warningLight,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  context.tr(
                    'WhatsApp did not share your phone number (username privacy / BSUID mode). Verification stays pending — please use SMS OTP below.',
                    'WhatsApp உங்கள் தொலைபேசி எண்ணைப் பகிரவில்லை (தனியுரிமை / BSUID பயன்முறை). கீழே SMS OTP மூலம் சரிபார்க்கவும்.',
                  ),
                  style: const TextStyle(fontSize: 12, color: AppColors.textDark),
                ),
              ),
            ] else if (_statusHint == 'sender_mismatch') ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.errorLight,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  context.tr(
                    'Message arrived from a different WhatsApp number than entered. Send from your exact number or verify using SMS OTP.',
                    'நீங்கள் உள்ளிட்ட எண்ணிலிருந்து அல்லாமல் வேறு WhatsApp எண்ணிலிருந்து செய்தி வந்தது. சரியான எண்ணிலிருந்து அனுப்பவும் அல்லது SMS OTP பயன்படுத்தவும்.',
                  ),
                  style: const TextStyle(fontSize: 12, color: AppColors.error),
                ),
              ),
            ],
            if (_whatsappError != null) ...[
              const SizedBox(height: 8),
              Text(
                _whatsappError!,
                style: const TextStyle(fontSize: 12, color: AppColors.error),
              ),
            ],
            const SizedBox(height: 10),
            if (_whatsappEnabled) const Divider(height: 16),
            if (!_otpSent) ...[
              PrimaryButton(
                label: (_showSmsFallback && _whatsappEnabled)
                    ? context.tr('Use SMS OTP Fallback', 'SMS OTP மாற்று முறை')
                    : context.tr('Send OTP', 'OTP அனுப்பு'),
                outlined: true,
                isLoading: _sendingOtp,
                icon: Icons.send_to_mobile_rounded,
                onPressed: _sendSmsOtp,
              ),
            ] else ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: AppTextField(
                      controller: _otpCtrl,
                      label: context.tr(
                        'Enter 6-Digit OTP *',
                        '6 இலக்க OTP உள்ளிடவும் *',
                      ),
                      keyboardType: TextInputType.number,
                      prefixIcon: Icons.password_rounded,
                    ),
                  ),
                  const SizedBox(width: 10),
                  SizedBox(
                    height: 52,
                    child: ElevatedButton(
                      onPressed: _verifyingOtp ? null : _verifySmsOtp,
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(104, 52),
                      ),
                      child: _verifyingOtp
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: AppColors.white,
                              ),
                            )
                          : Text(
                              context.tr('Verify OTP', 'சரிபார்'),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                    ),
                  ),
                ],
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: _sendingOtp ? null : _sendSmsOtp,
                  child: Text(context.tr('Resend OTP', 'மீண்டும் அனுப்பு')),
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

