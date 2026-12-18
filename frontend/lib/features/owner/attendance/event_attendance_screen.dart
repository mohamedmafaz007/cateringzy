import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../core/widgets/state_views.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/owner_repository.dart';

class EventAttendanceScreen extends ConsumerStatefulWidget {
  final String eventId;
  const EventAttendanceScreen({super.key, required this.eventId});

  @override
  ConsumerState<EventAttendanceScreen> createState() => _EventAttendanceScreenState();
}

class _EventAttendanceScreenState extends ConsumerState<EventAttendanceScreen> {
  bool _loading = true;
  bool _completing = false;
  String? _error;
  Map<String, dynamic>? _eventInfo;
  Map<String, dynamic>? _summary;
  List<AttendanceWorkerModel> _workers = [];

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
      final res = await ref.read(ownerRepositoryProvider).getAttendance(widget.eventId);
      if (!mounted) return;
      setState(() {
        _eventInfo = Map<String, dynamic>.from(res['event'] as Map);
        _summary = Map<String, dynamic>.from(res['summary'] as Map);
        _workers = res['workers'] as List<AttendanceWorkerModel>;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _mark(String workerProfileId, String status) async {
    try {
      await ref.read(ownerRepositoryProvider).markAttendance(
            eventId: widget.eventId,
            workerProfileId: workerProfileId,
            status: status,
          );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _completeEvent({bool confirmIncomplete = false}) async {
    setState(() => _completing = true);
    try {
      await ref
          .read(ownerRepositoryProvider)
          .completeEvent(widget.eventId, confirmIncomplete: confirmIncomplete);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Event marked as completed!',
              'நிகழ்வு முடிந்ததாக குறிக்கப்பட்டது!',
            ),
          ),
          backgroundColor: AppColors.success,
        ),
      );
      context.pop();
    } on AppException catch (e) {
      if (!mounted) return;
      final requiresConfirm = e.details?['requiresConfirmation'] == true;
      if (requiresConfirm) {
        final ok = await showConfirmDialog(
          context,
          title: context.tr('Incomplete Attendance', 'முழுமையற்ற வருகைப் பதிவு'),
          message: e.message,
          confirmLabel: context.tr('Complete Anyway', 'எப்படியும் முடி'),
          isDestructive: true,
        );
        if (ok) {
          await _completeEvent(confirmIncomplete: true);
          return;
        }
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.message), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _completing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isCompleted = _eventInfo?['status'] == 'COMPLETED';

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _eventInfo?['title']?.toString() ?? context.tr('Attendance', 'வருகைப் பதிவு'),
        ),
      ),
      body: SafeArea(
        child: _loading
            ? const SkeletonListView()
            : _error != null
                ? ErrorStateView(message: _error!, onRetry: _load)
                : Column(
                    children: [
                      if (_summary != null)
                        Container(
                          margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppColors.cardSky,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Row(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: Image.asset(
                                  AppImages.cardAttendance,
                                  width: 48,
                                  height: 48,
                                  fit: BoxFit.cover,
                                  alignment: Alignment.topCenter,
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: _CountChip(
                                        context.tr('Confirmed', 'உறுதி'),
                                        '${_summary!['totalConfirmed']}',
                                      ),
                                    ),
                                    Expanded(
                                      child: _CountChip(
                                        context.tr('Present', 'வந்தவர்'),
                                        '${_summary!['present']}',
                                      ),
                                    ),
                                    Expanded(
                                      child: _CountChip(
                                        context.tr('Absent', 'வராதவர்'),
                                        '${_summary!['absent']}',
                                      ),
                                    ),
                                    Expanded(
                                      child: _CountChip(
                                        context.tr('Unmarked', 'மீதம்'),
                                        '${_summary!['unmarked']}',
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      Expanded(
                        child: _workers.isEmpty
                            ? EmptyStateView(
                                icon: Icons.how_to_reg_rounded,
                                title: context.tr(
                                  'No Confirmed Workers',
                                  'உறுதியான பணியாளர்கள் இல்லை',
                                ),
                                subtitle: context.tr(
                                  'Accept worker applications first to manage event-day attendance.',
                                  'நிகழ்வு நாள் வருகையை நிர்வகிக்க முதலில் பணியாளர் விண்ணப்பங்களை ஏற்கவும்.',
                                ),
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _workers.length,
                                separatorBuilder: (_, __) => const SizedBox(height: 10),
                                itemBuilder: (_, i) {
                                  final w = _workers[i];
                                  return Card(
                                    child: Padding(
                                      padding: const EdgeInsets.all(14),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.stretch,
                                        children: [
                                          Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              CircleAvatar(
                                                radius: 20,
                                                backgroundColor: AppColors.primaryGreenLight,
                                                child: Text(
                                                  w.fullName.isNotEmpty
                                                      ? w.fullName[0].toUpperCase()
                                                      : 'W',
                                                  style: const TextStyle(
                                                    fontWeight: FontWeight.w800,
                                                    color: AppColors.primaryGreen,
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(width: 12),
                                              Expanded(
                                                flex: 3,
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      w.fullName,
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                          fontSize: 15.5,
                                                          fontWeight: FontWeight.w700),
                                                    ),
                                                    const SizedBox(height: 2),
                                                    Text(
                                                      w.mobileNumber,
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                          fontSize: 12.5,
                                                          color: AppColors.textMuted),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              Flexible(
                                                flex: 2,
                                                child: StatusBadge(status: w.status),
                                              ),
                                            ],
                                          ),
                                          if (!isCompleted) ...[
                                            const SizedBox(height: 12),
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: OutlinedButton(
                                                    onPressed: () =>
                                                        _mark(w.workerProfileId, 'ABSENT'),
                                                    style: OutlinedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      foregroundColor: AppColors.error,
                                                      side: const BorderSide(
                                                          color: AppColors.error),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    child: Text(
                                                      context.tr('Absent', 'வராதவர்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                                const SizedBox(width: 10),
                                                Expanded(
                                                  child: ElevatedButton(
                                                    onPressed: () =>
                                                        _mark(w.workerProfileId, 'PRESENT'),
                                                    style: ElevatedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    child: Text(
                                                      context.tr('Present', 'வந்தவர்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                  );
                                },
                              ),
                      ),
                      if (!isCompleted && _eventInfo?['status'] != 'CANCELLED')
                        Padding(
                          padding: const EdgeInsets.all(16),
                          child: PrimaryButton(
                            label: context.tr(
                              'Mark Event as Completed',
                              'நிகழ்வை முடிந்ததாக குறி',
                            ),
                            isLoading: _completing,
                            onPressed: () => _completeEvent(),
                          ),
                        ),
                    ],
                  ),
      ),
    );
  }
}

class _CountChip extends StatelessWidget {
  final String label;
  final String count;
  const _CountChip(this.label, this.count);

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          count,
          style: const TextStyle(
              fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.primaryGreenDark),
        ),
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
        ),
      ],
    );
  }
}
