import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/contact_launcher.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../core/widgets/state_views.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/shared_repository.dart';
import '../../../data/repositories/worker_repository.dart';

class WorkerEventDetailsScreen extends ConsumerStatefulWidget {
  final String eventId;
  const WorkerEventDetailsScreen({super.key, required this.eventId});

  @override
  ConsumerState<WorkerEventDetailsScreen> createState() => _WorkerEventDetailsScreenState();
}

class _WorkerEventDetailsScreenState extends ConsumerState<WorkerEventDetailsScreen> {
  bool _loading = true;
  bool _applying = false;
  String? _error;
  EventModel? _event;
  String? _selectedRoleSlug;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final ev = await ref.read(workerRepositoryProvider).getEventDetails(widget.eventId);
      if (mounted) {
        setState(() {
          _event = ev;
          if (ev.roleRequirements.isNotEmpty) {
            final currentStillOpen = ev.roleRequirements.any(
              (r) => r.categorySlug == _selectedRoleSlug && r.remainingVacancies > 0,
            );
            if (!currentStillOpen) {
              final openRoles = ev.roleRequirements.where((r) => r.remainingVacancies > 0);
              _selectedRoleSlug = openRoles.isNotEmpty ? openRoles.first.categorySlug : null;
            }
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  EventRoleRequirement? get _selectedRole {
    final ev = _event;
    if (ev == null || ev.roleRequirements.isEmpty) return null;
    final match = ev.roleRequirements.where((r) => r.categorySlug == _selectedRoleSlug);
    if (match.isNotEmpty) return match.first;
    final open = ev.roleRequirements.where((r) => r.remainingVacancies > 0);
    return open.isNotEmpty ? open.first : ev.roleRequirements.first;
  }

  Future<void> _applyNow() async {
    final ev = _event;
    if (ev != null && ev.roleRequirements.isNotEmpty && _selectedRoleSlug == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Please select a work category to apply for',
              'விண்ணப்பிக்க ஒரு பணி வகையைத் தேர்ந்தெடுக்கவும்',
            ),
          ),
        ),
      );
      return;
    }

    final role = _selectedRole;
    setState(() => _applying = true);
    try {
      await ref.read(workerRepositoryProvider).applyForEvent(
            widget.eventId,
            appliedRoleSlug: role?.categorySlug,
            appliedRoleName: role?.categoryName,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Application submitted! Owner has been notified.',
              'விண்ணப்பம் சமர்ப்பிக்கப்பட்டது! உரிமையாளருக்கு தெரிவிக்கப்பட்டது.',
            ),
          ),
          backgroundColor: AppColors.success,
        ),
      );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _applying = false);
    }
  }

  Future<void> _reportEvent() async {
    final reason = await showReasonDialog(
      context,
      title: context.tr('Report Event', 'நிகழ்வைப் புகார் செய்'),
      hint: context.tr(
        'Describe why this event should be reviewed...',
        'இந்த நிகழ்வை ஏன் மதிப்பாய்வு செய்ய வேண்டும் என்பதைக் குறிப்பிடவும்...',
      ),
      confirmLabel: context.tr('Submit Report', 'புகார் அனுப்பு'),
      requiredReason: true,
    );
    if (reason == null) return;
    try {
      await ref.read(sharedRepositoryProvider).submitReport(
            targetType: 'EVENT',
            targetEventId: widget.eventId,
            reason: reason,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Report submitted for admin review',
                'ஆய்விற்காக புகார் அனுப்பப்பட்டது',
              ),
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Event Details', 'நிகழ்வு விவரங்கள்')),
        actions: [
          IconButton(
            icon: const Icon(Icons.flag_outlined),
            tooltip: context.tr('Report Event', 'நிகழ்வைப் புகார் செய்'),
            onPressed: _reportEvent,
          ),
        ],
      ),
      body: SafeArea(
        child: _loading
            ? const SkeletonListView()
            : _error != null
                ? ErrorStateView(message: _error!, onRetry: _load)
                : _event == null
                    ? const SizedBox.shrink()
                    : Column(
                        children: [
                          Expanded(
                            child: SingleChildScrollView(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(18),
                                    decoration: BoxDecoration(
                                      color: AppColors.emeraldFeature,
                                      borderRadius: BorderRadius.circular(22),
                                      border: const Border(
                                        bottom: BorderSide(
                                          color: AppColors.accentGold,
                                          width: 3,
                                        ),
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            Flexible(
                                              child: Container(
                                                padding: const EdgeInsets.symmetric(
                                                    horizontal: 10, vertical: 4),
                                                decoration: BoxDecoration(
                                                  color: AppColors.white
                                                      .withValues(alpha: 0.14),
                                                  borderRadius:
                                                      BorderRadius.circular(20),
                                                  border: Border.all(
                                                    color: AppColors.white
                                                        .withValues(alpha: 0.24),
                                                  ),
                                                ),
                                                child: Text(
                                                  context.l10n.category(
                                                    _event!.eventCategoryName ??
                                                        _event!.city,
                                                  ),
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(
                                                    color: AppColors.white,
                                                    fontSize: 11.5,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                                ),
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            StatusBadge(
                                              status: _event!.myApplicationStatus ??
                                                  _event!.status,
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 14),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 12, vertical: 7),
                                          decoration: BoxDecoration(
                                            color: AppColors.white
                                                .withValues(alpha: 0.12),
                                            borderRadius:
                                                BorderRadius.circular(12),
                                            border: Border.all(
                                              color: AppColors.accentGold
                                                  .withValues(alpha: 0.45),
                                            ),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(
                                                Icons.storefront_rounded,
                                                size: 17,
                                                color: AppColors.accentGold,
                                              ),
                                              const SizedBox(width: 8),
                                              Flexible(
                                                child: Text(
                                                  _event!.ownerBusinessName ??
                                                      context.tr(
                                                        'Catering Service',
                                                        'கேட்டரிங் சேவை',
                                                      ),
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(
                                                    color: AppColors.accentGold,
                                                    fontSize: 14,
                                                    fontWeight: FontWeight.w800,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(height: 10),
                                        Text(
                                          _event!.title,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: AppColors.white,
                                            fontSize: 21,
                                            height: 1.25,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  Container(
                                    padding: const EdgeInsets.all(16),
                                    decoration: BoxDecoration(
                                      color: AppColors.primaryGreenLight,
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(
                                        color: AppColors.primaryGreen
                                            .withValues(alpha: 0.28),
                                      ),
                                    ),
                                    child: Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                context.tr('Compensation', 'ஊதியம்'),
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w600,
                                                  color: AppColors.textMuted,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                _event!.myAppliedSalary != null
                                                    ? '${DateFormatter.formatCurrency(_event!.myAppliedSalary!)} ${context.l10n.salaryBasis(_event!.salaryBasis)}'
                                                    : (_selectedRole != null
                                                        ? '${DateFormatter.formatCurrency(_selectedRole!.salaryAmount)} ${context.l10n.salaryBasis(_event!.salaryBasis)}'
                                                        : _event!.salarySummary(
                                                            context.l10n.salaryBasis(_event!.salaryBasis),
                                                          )),
                                                style: const TextStyle(
                                                  fontSize: 20,
                                                  fontWeight: FontWeight.w800,
                                                  color: AppColors.primaryGreenDark,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Column(
                                          crossAxisAlignment: CrossAxisAlignment.end,
                                          children: [
                                            Text(
                                              context.tr('Vacancies Left', 'மீதமுள்ள இடங்கள்'),
                                              style: const TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.w600,
                                                color: AppColors.textMuted,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${_event!.remainingVacancies} / ${_event!.workersRequired}',
                                              style: const TextStyle(
                                                fontSize: 18,
                                                fontWeight: FontWeight.w800,
                                                color: AppColors.primaryGreen,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  if (_event!.roleRequirements.isNotEmpty) ...[
                                    Card(
                                      child: Padding(
                                        padding: const EdgeInsets.all(16),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.stretch,
                                          children: [
                                            Text(
                                              _event!.myApplicationStatus == null
                                                  ? context.tr(
                                                      'Select Work Category to Apply',
                                                      'விண்ணப்பிக்க பணி வகையைத் தேர்வு செய்க',
                                                    )
                                                  : context.tr(
                                                      'Work Categories & Pay',
                                                      'பணி வகைகள் & ஊதியம்',
                                                    ),
                                              style: const TextStyle(
                                                fontSize: 15,
                                                fontWeight: FontWeight.w800,
                                                color: AppColors.textDark,
                                              ),
                                            ),
                                            const SizedBox(height: 10),
                                            ..._event!.roleRequirements.map((role) {
                                              final canReapply =
                                                  _event!.myApplicationStatus == 'REJECTED' ||
                                                      _event!.myApplicationStatus == 'WITHDRAWN';
                                              final canPick =
                                                  (_event!.myApplicationStatus == null || canReapply) &&
                                                      _event!.status == 'PUBLISHED' &&
                                                      role.remainingVacancies > 0;
                                              final isSelected = _selectedRoleSlug == role.categorySlug;
                                              final isMyAppliedRole =
                                                  !canReapply &&
                                                      _event!.myAppliedRoleSlug == role.categorySlug;
                                              final highlighted = isMyAppliedRole || (canPick && isSelected);
                                              return Padding(
                                                padding: const EdgeInsets.only(bottom: 10),
                                                child: Material(
                                                  color: highlighted
                                                      ? AppColors.primaryGreenLight
                                                          .withValues(alpha: 0.65)
                                                      : AppColors.surfaceVariant,
                                                  borderRadius: BorderRadius.circular(14),
                                                  child: InkWell(
                                                    borderRadius: BorderRadius.circular(14),
                                                    onTap: canPick
                                                        ? () => setState(
                                                              () => _selectedRoleSlug =
                                                                  role.categorySlug,
                                                            )
                                                        : null,
                                                    child: Container(
                                                      padding: const EdgeInsets.all(12),
                                                      decoration: BoxDecoration(
                                                        borderRadius: BorderRadius.circular(14),
                                                        border: Border.all(
                                                          color: highlighted
                                                              ? AppColors.primaryGreen
                                                              : AppColors.border,
                                                          width: highlighted ? 1.5 : 1,
                                                        ),
                                                      ),
                                                      child: Row(
                                                        children: [
                                                          Icon(
                                                            highlighted
                                                                ? Icons.check_circle_rounded
                                                                : (role.remainingVacancies > 0
                                                                    ? Icons.radio_button_unchecked_rounded
                                                                    : Icons.block_rounded),
                                                            color: highlighted
                                                                ? AppColors.primaryGreen
                                                                : AppColors.textMuted,
                                                            size: 20,
                                                          ),
                                                          const SizedBox(width: 10),
                                                          Expanded(
                                                            child: Column(
                                                              crossAxisAlignment:
                                                                  CrossAxisAlignment.start,
                                                              children: [
                                                                Text(
                                                                  context.l10n.category(
                                                                      role.categoryName),
                                                                  style: const TextStyle(
                                                                    fontSize: 14,
                                                                    fontWeight: FontWeight.w700,
                                                                    color: AppColors.textDark,
                                                                  ),
                                                                ),
                                                                const SizedBox(height: 2),
                                                                Text(
                                                                  '${role.workersNeeded} ${context.tr('members required', 'நபர்கள் தேவை')} • ${role.remainingVacancies} ${context.tr('left', 'மீதம்')}',
                                                                  style: const TextStyle(
                                                                    fontSize: 12.5,
                                                                    color: AppColors.textMuted,
                                                                  ),
                                                                ),
                                                              ],
                                                            ),
                                                          ),
                                                          const SizedBox(width: 8),
                                                          Container(
                                                            padding: const EdgeInsets.symmetric(
                                                                horizontal: 10, vertical: 6),
                                                            decoration: BoxDecoration(
                                                              color: AppColors.white,
                                                              borderRadius:
                                                                  BorderRadius.circular(10),
                                                              border: Border.all(
                                                                color: AppColors.border,
                                                              ),
                                                            ),
                                                            child: Text(
                                                              '₹${role.salaryAmount.toStringAsFixed(0)} ${context.l10n.salaryBasis(_event!.salaryBasis)}',
                                                              style: const TextStyle(
                                                                fontSize: 12.5,
                                                                fontWeight: FontWeight.w800,
                                                                color: AppColors.primaryGreen,
                                                              ),
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              );
                                            }),
                                          ],
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 14),
                                  ],
                                  Card(
                                    child: Padding(
                                      padding: const EdgeInsets.all(16),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.stretch,
                                        children: [
                                          Text(
                                            context.tr(
                                              'Schedule & Location',
                                              'நேரம் & மண்டப இடம்',
                                            ),
                                            style: const TextStyle(
                                              fontSize: 15,
                                              fontWeight: FontWeight.w800,
                                              color: AppColors.textDark,
                                            ),
                                          ),
                                          const SizedBox(height: 14),
                                          _DetailRow(
                                            Icons.calendar_today_rounded,
                                            context.tr('Event Date', 'நிகழ்வு தேதி'),
                                            DateFormatter.formatDate(_event!.eventDate),
                                          ),
                                          _DetailRow(
                                            Icons.access_time_rounded,
                                            context.tr('Shift Timing', 'பணி நேரம்'),
                                            '${DateFormatter.formatTimeRange12h(_event!.startTime, _event!.endTime)} (${DateFormatter.computeDurationLabel(_event!.startTime, _event!.endTime)})',
                                          ),
                                          _DetailRow(
                                            Icons.location_on_rounded,
                                            context.tr('Venue & Address', 'இடம் & முகவரி'),
                                            '${_event!.venueName}\n${_event!.address}, ${_event!.city}, ${_event!.state} - ${_event!.postalCode}',
                                            isLast: true,
                                          ),
                                          const SizedBox(height: 14),
                                          Material(
                                            color: AppColors.primaryGreenLight
                                                .withValues(alpha: 0.65),
                                            borderRadius: BorderRadius.circular(14),
                                            child: InkWell(
                                              borderRadius: BorderRadius.circular(14),
                                              onTap: () =>
                                                  ContactLauncher.openMapsDirections(
                                                context,
                                                latitude: _event!.latitude,
                                                longitude: _event!.longitude,
                                                addressQuery:
                                                    '${_event!.venueName}, ${_event!.address}, ${_event!.city}, ${_event!.state} ${_event!.postalCode}',
                                              ),
                                              child: Container(
                                                padding: const EdgeInsets.symmetric(
                                                    horizontal: 14, vertical: 12),
                                                decoration: BoxDecoration(
                                                  borderRadius: BorderRadius.circular(14),
                                                  border: Border.all(
                                                    color: AppColors.primaryGreen
                                                        .withValues(alpha: 0.35),
                                                  ),
                                                ),
                                                child: Row(
                                                  children: [
                                                    const Icon(
                                                      Icons.directions_rounded,
                                                      size: 20,
                                                      color: AppColors.primaryGreen,
                                                    ),
                                                    const SizedBox(width: 10),
                                                    Expanded(
                                                      child: Text(
                                                        context.tr(
                                                          'Get Directions in Maps',
                                                          'வரைபடத்தில் வழியைத் திற',
                                                        ),
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: const TextStyle(
                                                          fontSize: 13.5,
                                                          fontWeight: FontWeight.w700,
                                                          color: AppColors.primaryGreenDark,
                                                        ),
                                                      ),
                                                    ),
                                                    const Icon(
                                                      Icons.open_in_new_rounded,
                                                      size: 17,
                                                      color: AppColors.primaryGreen,
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ),
                                          ),
                                          const Divider(height: 28),
                                          _DetailRow(
                                            Icons.hourglass_bottom_rounded,
                                            context.tr(
                                              'Apply Before',
                                              'விண்ணப்பிக்க கடைசி நேரம்',
                                            ),
                                            DateFormatter.formatDateTime(
                                                _event!.applicationClosingDate),
                                            isLast: true,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  Card(
                                    child: Padding(
                                      padding: const EdgeInsets.all(16),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            context.tr(
                                              'Perks & Amenities',
                                              'சலுகைகள் & வசதிகள்',
                                            ),
                                            style: const TextStyle(
                                                fontSize: 15, fontWeight: FontWeight.w800),
                                          ),
                                          const SizedBox(height: 10),
                                          Wrap(
                                            spacing: 8,
                                            runSpacing: 6,
                                            children: [
                                              Chip(
                                                avatar: Icon(
                                                  _event!.foodAvailable
                                                      ? Icons.check_circle_rounded
                                                      : Icons.cancel_outlined,
                                                  size: 18,
                                                  color: _event!.foodAvailable
                                                      ? AppColors.success
                                                      : AppColors.textLight,
                                                ),
                                                label: Text(_event!.foodAvailable
                                                    ? context.tr('Food Provided', 'உணவு உண்டு')
                                                    : context.tr('No Food', 'உணவு இல்லை')),
                                              ),
                                              Chip(
                                                avatar: Icon(
                                                  _event!.uniformAvailable
                                                      ? Icons.check_circle_rounded
                                                      : Icons.cancel_outlined,
                                                  size: 18,
                                                  color: _event!.uniformAvailable
                                                      ? AppColors.success
                                                      : AppColors.textLight,
                                                ),
                                                label: Text(_event!.uniformAvailable
                                                    ? context.tr('Uniform Provided', 'சீருடை உண்டு')
                                                    : context.tr('Own Attire', 'சொந்த உடை')),
                                              ),
                                              if (_event!.accommodationAvailable)
                                                Chip(
                                                  avatar: const Icon(Icons.hotel_rounded,
                                                      size: 18, color: AppColors.success),
                                                  label: Text(
                                                    context.tr('Accommodation', 'தங்குமிடம்'),
                                                  ),
                                                ),
                                            ],
                                          ),
                                          const SizedBox(height: 16),
                                            Text(
                                              context.tr('Job Summary', 'பணி சுருக்கம்'),
                                              style: const TextStyle(
                                                  fontSize: 15, fontWeight: FontWeight.w800),
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              _event!.description,
                                              style: const TextStyle(
                                                color: AppColors.textDark,
                                                height: 1.45,
                                              ),
                                            ),
                                            if (_event!.additionalInstructions != null &&
                                                _event!.additionalInstructions!.isNotEmpty) ...[
                                              const Divider(height: 24),
                                              Text(
                                                context.tr(
                                                  'Additional Instructions',
                                                  'கூடுதல் வழிமுறைகள்',
                                                ),
                                                style: const TextStyle(
                                                    fontSize: 15, fontWeight: FontWeight.w800),
                                              ),
                                              const SizedBox(height: 6),
                                              Text(
                                                _event!.additionalInstructions!,
                                                style: const TextStyle(
                                                  color: AppColors.textMuted,
                                                  height: 1.4,
                                                ),
                                              ),
                                            ],
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  if (_event!.ownerMobileNumber != null)
                                    Card(
                                      color: AppColors.primaryGreenLight,
                                      child: Padding(
                                        padding: const EdgeInsets.all(16),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              context.tr(
                                                'Owner Contact (Unlocked)',
                                                'உரிமையாளர் தொடர்பு (திறக்கப்பட்டது)',
                                              ),
                                              style: const TextStyle(
                                                  fontSize: 15,
                                                  fontWeight: FontWeight.w800,
                                                  color: AppColors.primaryGreenDark),
                                            ),
                                            const SizedBox(height: 10),
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: OutlinedButton.icon(
                                                    onPressed: () =>
                                                        ContactLauncher.callNumber(
                                                            context, _event!.ownerMobileNumber!),
                                                    icon: const Icon(Icons.call_rounded, size: 18),
                                                    label: Text(
                                                      context.tr(
                                                        'Call Owner',
                                                        'உரிமையாளரை அழை',
                                                      ),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                                const SizedBox(width: 10),
                                                Expanded(
                                                  child: ElevatedButton.icon(
                                                    onPressed: () =>
                                                        ContactLauncher.openWhatsApp(
                                                      context,
                                                      phone: _event!.ownerMobileNumber!,
                                                      message:
                                                          'Hello ${_event!.ownerFullName ?? ''}, I am confirmed via Cateringzy for "${_event!.title}".',
                                                    ),
                                                    icon: const Icon(Icons.chat_rounded, size: 18),
                                                    label: Text(
                                                      context.tr('WhatsApp', 'வாட்ஸ்அப்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                    )
                                  else if (_event!.contactHiddenReason != null)
                                    Container(
                                      padding: const EdgeInsets.all(14),
                                      decoration: BoxDecoration(
                                        color: AppColors.surfaceVariant,
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Row(
                                        children: [
                                          const Icon(Icons.lock_outline_rounded,
                                              size: 18, color: AppColors.textMuted),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Text(
                                              context.tr(
                                                _event!.contactHiddenReason!,
                                                'உங்கள் விண்ணப்பம் ஏற்கப்பட்டதும் தொடர்பு விவரங்கள் திறக்கப்படும்',
                                              ),
                                              style: const TextStyle(
                                                  fontSize: 12.5, color: AppColors.textMuted),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          if ((_event!.myApplicationStatus == null ||
                                  _event!.myApplicationStatus == 'REJECTED' ||
                                  _event!.myApplicationStatus == 'WITHDRAWN') &&
                              _event!.status == 'PUBLISHED' &&
                              _event!.remainingVacancies > 0)
                            Container(
                              decoration: const BoxDecoration(
                                color: AppColors.white,
                                border: Border(top: BorderSide(color: AppColors.border)),
                              ),
                              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (_event!.myApplicationStatus == 'REJECTED' ||
                                      _event!.myApplicationStatus == 'WITHDRAWN') ...[
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 12, vertical: 8),
                                      margin: const EdgeInsets.only(bottom: 10),
                                      decoration: BoxDecoration(
                                        color: AppColors.warningLight,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        _event!.myApplicationStatus == 'REJECTED'
                                            ? context.tr(
                                                'Previous application was rejected${(_event!.myApplicationRejectionReason?.trim().isNotEmpty ?? false) ? ': ${_event!.myApplicationRejectionReason}' : ''}. You can apply again.',
                                                'முந்தைய விண்ணப்பம் நிராகரிக்கப்பட்டது${(_event!.myApplicationRejectionReason?.trim().isNotEmpty ?? false) ? ': ${_event!.myApplicationRejectionReason}' : ''}. நீங்கள் மீண்டும் விண்ணப்பிக்கலாம்.',
                                              )
                                            : context.tr(
                                                'You withdrew earlier. You can apply again if slots are available.',
                                                'முன்பு திரும்பப் பெற்றீர்கள். இடங்கள் இருந்தால் மீண்டும் விண்ணப்பிக்கலாம்.',
                                              ),
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.textDark,
                                        ),
                                      ),
                                    ),
                                  ],
                                  PrimaryButton(
                                    label: (_event!.myApplicationStatus == 'REJECTED' ||
                                            _event!.myApplicationStatus == 'WITHDRAWN')
                                        ? (_selectedRole != null
                                            ? '${context.tr('Apply Again as', 'மீண்டும் விண்ணப்பி')} ${context.l10n.category(_selectedRole!.categoryName)}'
                                            : context.tr('Apply Again', 'மீண்டும் விண்ணப்பி'))
                                        : (_selectedRole != null
                                            ? '${context.tr('Apply as', 'விண்ணப்பி')} ${context.l10n.category(_selectedRole!.categoryName)}'
                                            : context.tr('Apply Now', 'இப்போது விண்ணப்பி')),
                                    icon: Icons.send_rounded,
                                    isLoading: _applying,
                                    onPressed: _applyNow,
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final bool isLast;
  const _DetailRow(this.icon, this.label, this.value, {this.isLast = false});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: isLast ? 0 : 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: AppColors.primaryGreenLight,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, size: 17, color: AppColors.primaryGreen),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textMuted,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  value,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    height: 1.35,
                    color: AppColors.textDark,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
