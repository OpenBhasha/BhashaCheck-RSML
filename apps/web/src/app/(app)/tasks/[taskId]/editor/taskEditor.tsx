"use client";

import {
  MIN_SEGMENT_MS,
  PLAYBACK_SPEEDS,
  type Segment,
  type Speaker,
  type TaskDetailResponse,
  type UpdateTaskDefaultsRequest,
} from "@bhashacheck/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { errorMessage } from "@/components/forms";
import { TaskInfoModal } from "@/components/taskInfoModal";
import { neighbourTasks, rememberTask } from "@/lib/continueTask";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { usePreferences } from "@/lib/preferences";
import { languagesOf } from "@/lib/tagSets";
import { queryKeys, useProjectTasks } from "@/lib/queries";
import { DownloadRsmlButton } from "./downloadRsmlButton";
import { EditorStatus, ViewControls } from "./editorToolbar";
import { FlagModal } from "./flagModal";
import { HistoryDrawer } from "./historyDrawer";
import { InsightsModal } from "./insightsModal";
import { regionLabel } from "./labels";
import { createPlayheadStore } from "./playhead";
import { SegmentList } from "./segmentList";
import type { RowHandlers, SegmentMarks } from "./segmentRow";
import { ShortcutsModal } from "./shortcutsModal";
import { SpeakerModal } from "./speakerModal";
import { SettingsDrawer } from "./settingsDrawer";
import { SmallWindowNotice } from "./smallWindowNotice";
import { TaskHeader } from "./taskHeader";
import { TranscriptSetup } from "./transcriptSetup";
import { useAutosave } from "./useAutosave";
import { useEditorActions } from "./useEditorActions";
import { useEditorShortcuts } from "./useEditorShortcuts";
import { useRowActivation } from "./useRowActivation";
import type { RsmlSettings } from "./useRsmlEditor";
import { useRsmlIssues } from "./useRsmlIssues";
import { type EditorSnapshot, useSegmentNavigation } from "./useSegmentNavigation";
import { useTranscriptImport } from "./useTranscriptImport";
import { useWaveform } from "./useWaveform";
import { WaveformPanel } from "./waveformPanel";
import type { WaveformPlayer } from "./waveformPlayer";

const NEW_SEGMENT_MIN_SPAN_MS = 1000;
const FIRST_SEGMENT_SPAN_MS = 2000;
const SEEK_STEP_MS = 2000;

type Modal =
  | { kind: "shortcuts" }
  | { kind: "settings" }
  | { kind: "history" }
  | { kind: "insights" }
  | { kind: "info" }
  | { kind: "flag"; segmentId: string }
  | {
      kind: "speaker";
      speaker: Speaker | null;
      forSegmentId: string | null;
      languages: Record<string, string>;
    };

function knownLanguages(detail: TaskDetailResponse): Record<string, string> {
  const languages = { ...languagesOf(detail.project.tagOverrides) };
  for (const speaker of detail.speakers) {
    if (speaker.language && !(speaker.language in languages)) {
      languages[speaker.language] = speaker.language;
    }
  }
  return languages;
}

function segmentAt(segments: readonly Segment[], timeMs: number): Segment | undefined {
  return segments.find(
    (segment) =>
      timeMs > segment.startMs + MIN_SEGMENT_MS && timeMs < segment.endMs - MIN_SEGMENT_MS,
  );
}

export function TaskEditor({ detail, userId }: { detail: TaskDetailResponse; userId: string }) {
  const { task, segments, speakers, project, defaults } = detail;
  const readOnly = !detail.canEdit;
  const isReviewer = task.reviewer?.id === userId;
  const inReview = task.stage === "verification";
  const reviewStarted = task.status === "in_progress" || task.status === "completed";
  const showReviewed = inReview && reviewStarted && (isReviewer || project.access === "manage");
  const verifiedLocked = task.assignee?.id !== userId;
  const reviewedLocked = !isReviewer;
  const working: SegmentMarks["working"] = showReviewed && isReviewer ? "reviewed" : "verified";
  const marks = useMemo(
    () => ({ working, showReviewed, verifiedLocked, reviewedLocked }),
    [working, showReviewed, verifiedLocked, reviewedLocked],
  );
  const canImport = !readOnly && (project.access === "manage" || task.stage === "transcription");
  const durationMs = task.audio.durationMs;
  const toast = useToast();
  const api = useApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const projectTasks = useProjectTasks(project.id);
  const { preferences, update: updatePreferences } = usePreferences();
  const [playhead] = useState(() => createPlayheadStore(durationMs));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [looping, setLooping] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const snapshot = useRef<EditorSnapshot>({ segments, activeId, flaggedOnly });
  const latestDetail = useRef(detail);

  useEffect(() => rememberTask(project.id, task.id), [project.id, task.id]);

  useLayoutEffect(() => {
    snapshot.current = { segments, activeId, flaggedOnly };
    latestDetail.current = detail;
  });

  const onSaveError = useCallback(
    (error: unknown) => {
      toast(errorMessage(error), "error");
      void queryClient.invalidateQueries({ queryKey: queryKeys.task(task.id) });
    },
    [toast, queryClient, task.id],
  );
  const autosave = useAutosave({ taskId: task.id, onError: onSaveError });
  const actions = useEditorActions(task.id, autosave);
  const importer = useTranscriptImport({
    taskId: task.id,
    projectId: project.id,
    segmentCount: segments.length,
    autosave,
  });
  const { live, register } = useRowActivation(listRef);
  const issues = useRsmlIssues(segments, project.tagOverrides);

  const playerRef = useRef<WaveformPlayer | null>(null);
  const navigation = useSegmentNavigation({
    listRef,
    snapshot,
    playerRef,
    setActiveId,
    setFlaggedOnly,
  });

  const addSegment = useCallback(
    async (startMs: number, endMs: number, speakerId?: number | null) => {
      const created = await actions.addSegment(startMs, endMs, speakerId);
      if (created) navigation.select(created.id, { focus: true });
    },
    [actions, navigation],
  );

  const { containerRef, status } = useWaveform({
    taskId: task.id,
    playerRef,
    audio: detail.audio,
    durationMs,
    refreshAudioUrl: async () => {
      try {
        return (await tasksApi.audio(api, task.id)).audio.url;
      } catch (error) {
        toast(errorMessage(error), "error");
        return null;
      }
    },
    zoom: preferences.zoom,
    speed: preferences.speed,
    handlers: {
      onRegionUpdate: (segmentId, startMs, endMs) => {
        const start = Math.max(0, startMs);
        autosave.edit(segmentId, {
          startMs: start,
          endMs: Math.max(start + MIN_SEGMENT_MS, endMs),
        });
      },
      onRegionClick: (segmentId) => navigation.select(segmentId, { scroll: true }),
      onRegionCreate: (startMs, endMs) => void addSegment(startMs, endMs),
      onTime: (timeMs) => {
        playhead.set({ timeMs });
        if (playhead.get().playing) navigation.followPlayback(timeMs);
      },
      onView: (viewStartMs, viewEndMs) => playhead.set({ viewStartMs, viewEndMs }),
      onPlayState: (playing, playingSegmentId) => playhead.set({ playing, playingSegmentId }),
    },
  });

  useEffect(() => {
    if (status !== "ready") return;
    playerRef.current?.syncRegions(
      segments.map((segment, index) => ({
        id: segment.id,
        startMs: segment.startMs,
        endMs: segment.endMs,
        verified: segment.verified,
        flagged: segment.flagged,
        speakerId: segment.speakerId,
        label: regionLabel(segment, index, speakers),
      })),
    );
  }, [segments, speakers, status, playerRef]);

  useEffect(() => {
    if (status === "ready") playerRef.current?.highlight(activeId);
  }, [activeId, status, playerRef]);

  useEffect(() => {
    if (status === "ready") playerRef.current?.setLoop(looping ? activeId : null);
  }, [looping, activeId, status, playerRef]);

  const openSpeakerModal = useCallback((speaker: Speaker | null, forSegmentId: string | null) => {
    const languages = knownLanguages(latestDetail.current);
    setModal({ kind: "speaker", speaker, forSegmentId, languages });
  }, []);

  const handlers = useMemo<RowHandlers>(
    () => ({
      select: (segmentId, options) => navigation.select(segmentId, options),
      edit: (segmentId, patch, debounce = false) => autosave.edit(segmentId, patch, { debounce }),
      editTime: (segmentId, edge, ms) => {
        const segment = snapshot.current.segments.find((candidate) => candidate.id === segmentId);
        if (!segment) return;
        const value = Math.max(0, Math.min(ms, durationMs));
        autosave.edit(
          segmentId,
          edge === "start"
            ? { startMs: Math.max(0, Math.min(value, segment.endMs - MIN_SEGMENT_MS)) }
            : { endMs: Math.max(value, segment.startMs + MIN_SEGMENT_MS) },
        );
      },
      addSpeakerFor: (segmentId) => openSpeakerModal(null, segmentId),
      openFlag: (segmentId) => setModal({ kind: "flag", segmentId }),
      togglePlay: (segmentId) => {
        navigation.select(segmentId);
        playerRef.current?.toggleSegment(segmentId);
      },
      remove: (segmentId) => void actions.removeSegment(segmentId),
      addAfter: (segmentId) => {
        const segment = snapshot.current.segments.find((candidate) => candidate.id === segmentId);
        if (!segment) return;
        const span = Math.max(NEW_SEGMENT_MIN_SPAN_MS, segment.endMs - segment.startMs);
        void addSegment(segment.endMs, Math.min(segment.endMs + span, durationMs));
      },
      mergeNext: (segmentId) => {
        void actions.mergeNext(segmentId).then((merged) => {
          if (merged) navigation.select(merged.id, { focus: true });
        });
      },
    }),
    [navigation, autosave, actions, addSegment, openSpeakerModal, playerRef, durationMs],
  );

  const rsmlSettings = useMemo<RsmlSettings>(
    () => ({
      enabled: project.rsmlEnabled,
      tagOverrides: project.tagOverrides,
      renderMode: preferences.renderMode,
      hideDisfluencies: preferences.hideDisfluencies,
      preferred: {
        language: project.defaultCodeMixLanguage,
        dialect: defaults.defaultDialect ?? project.defaultDialect,
        accent: defaults.defaultAccent ?? project.defaultAccent,
        domain: defaults.defaultDomain ?? project.defaultDomain,
      },
    }),
    [project, defaults, preferences.renderMode, preferences.hideDisfluencies],
  );

  function addFirstSegment(): void {
    const [first] = segments;
    if (first) {
      const span = Math.max(NEW_SEGMENT_MIN_SPAN_MS, first.endMs - first.startMs);
      void addSegment(Math.max(0, first.startMs - span), first.startMs);
      return;
    }
    const start = playerRef.current?.currentTimeMs() ?? 0;
    void addSegment(start, Math.min(start + FIRST_SEGMENT_SPAN_MS, durationMs));
  }

  function splitAtPlayhead(): void {
    const timeMs = playerRef.current?.currentTimeMs() ?? 0;
    const segment = segmentAt(segments, timeMs);
    if (!segment) {
      toast("Move the playhead inside a segment to split it there.", "info");
      return;
    }
    void actions.split(segment.id, timeMs).then((created) => {
      if (created) navigation.select(created.id, { focus: true });
    });
  }

  function jumpToIssue(kind: "errors" | "warnings"): void {
    const first = issues?.[kind][0];
    if (!first) {
      toast(`No RSML ${kind}.`, "info");
      return;
    }
    setFlaggedOnly(false);
    navigation.select(first.id, { seek: true, scroll: true, focus: true });
  }

  function toggleFlaggedOnly(): void {
    if (!flaggedOnly && !segments.some((segment) => segment.flagged)) {
      toast("No flagged segments.", "info");
      return;
    }
    setFlaggedOnly(!flaggedOnly);
    if (flaggedOnly && activeId) navigation.select(activeId, { scroll: true });
    else listRef.current?.scrollTo({ top: 0 });
  }

  function stepSpeed(direction: 1 | -1): void {
    const index = PLAYBACK_SPEEDS.indexOf(preferences.speed);
    const next = PLAYBACK_SPEEDS[index + direction];
    if (next !== undefined) updatePreferences({ speed: next });
  }

  function setSpeed(value: number): void {
    const speed = PLAYBACK_SPEEDS.find((candidate) => candidate === value);
    if (speed !== undefined) updatePreferences({ speed });
  }

  const neighbours = neighbourTasks(projectTasks.data?.tasks ?? [], task.id, {
    userId,
    manage: project.access === "manage",
  });
  const cannotCheck = readOnly || (working === "verified" ? verifiedLocked : reviewedLocked);

  useEditorShortcuts(
    {
      toggleHelp: () => setModal(modal?.kind === "shortcuts" ? null : { kind: "shortcuts" }),
      playPause: () => playerRef.current?.playPause(),
      playActiveSegment: () => {
        if (activeId) playerRef.current?.toggleSegment(activeId);
      },
      stepSpeed,
      verifyAndNext: () => {
        const active = segments.find((segment) => segment.id === activeId);
        if (active && !active[working] && !cannotCheck) {
          autosave.edit(active.id, { [working]: true });
        }
        const last = segments.findLast((segment) => !flaggedOnly || segment.flagged);
        const finishing = project.navigationButtons && !cannotCheck;
        if (finishing && active && active.id === last?.id) void finishTask(active.id);
        else navigation.stepSegment(1);
      },
      stepSegment: navigation.stepSegment,
      seek: (direction) => {
        const player = playerRef.current;
        if (!player) return;
        const target = player.currentTimeMs() + direction * SEEK_STEP_MS;
        player.seekTo(Math.max(0, Math.min(target, durationMs)));
      },
    },
    modal !== null,
  );

  async function openTask(taskId: string): Promise<void> {
    if (await autosave.flush()) router.push(`/tasks/${taskId}`);
  }

  async function finishTask(justChecked?: string): Promise<void> {
    const unchecked = segments.filter((segment) => !segment[working] && segment.id !== justChecked);
    const [first] = unchecked;
    if (first) {
      setFlaggedOnly(false);
      navigation.select(first.id, { seek: true, scroll: true, focus: true });
      const count = unchecked.length;
      toast(`${count} segment${count === 1 ? "" : "s"} still to check.`, "info");
      return;
    }
    if (segments.length === 0) {
      toast("Add a segment before finishing this task.", "info");
      return;
    }
    const nextId = neighbours.nextOpen?.id;
    if (!(await autosave.flush()) || !(await submitOwnStage())) return;
    if (nextId) router.push(`/tasks/${nextId}`);
    else toast("You have no other open task.", "info");
  }

  async function submitOwnStage(): Promise<boolean> {
    const worker = inReview ? task.reviewer?.id : task.assignee?.id;
    if (worker !== userId || task.status === "completed") return true;
    const fresh = await tasksApi.get(api, task.id);
    if (fresh.task.status === "assigned" && !(await actions.transition("start"))) return false;
    return actions.transition("submit");
  }

  async function saveDefaults(patch: UpdateTaskDefaultsRequest): Promise<void> {
    try {
      await tasksApi.updateDefaults(api, task.id, patch);
      queryClient.setQueryData<TaskDetailResponse>(queryKeys.task(task.id), (current) =>
        current ? { ...current, defaults: { ...current.defaults, ...patch } } : current,
      );
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function saveMetadata(metadata: Record<string, string>): Promise<boolean> {
    try {
      const saved = await tasksApi.updateMetadata(api, task.id, { metadata });
      queryClient.setQueryData<TaskDetailResponse>(queryKeys.task(task.id), (current) =>
        current ? { ...current, task: saved.task } : current,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(project.id) });
      toast("Metadata saved.", "success");
      setModal(null);
      return true;
    } catch (error) {
      toast(errorMessage(error), "error");
      return false;
    }
  }

  const closeModal = useCallback(() => setModal(null), []);
  const flagTarget =
    modal?.kind === "flag" ? segments.find((segment) => segment.id === modal.segmentId) : null;

  return (
    <div
      className="task-editor"
      style={{ "--rsml-font-size": `${preferences.fontSize}px` } as CSSProperties}
    >
      <SmallWindowNotice projectId={project.id} />
      <TaskHeader
        detail={detail}
        userId={userId}
        nav={
          project.navigationButtons
            ? {
                previousId: neighbours.previous?.id,
                nextId: neighbours.next?.id,
                onOpen: (taskId) => void openTask(taskId),
                onSaveAndNext: cannotCheck ? undefined : () => void finishTask(),
              }
            : null
        }
        onTransition={actions.transition}
        onOpenHistory={() => setModal({ kind: "history" })}
        onJumpToLatest={() => navigation.jumpToLatest(working)}
        onOpenSettings={() => setModal({ kind: "settings" })}
        onOpenInfo={() => {
          setModal({ kind: "info" });
          void autosave
            .flush()
            .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.task(task.id) }));
        }}
      />
      <SegmentList
        listRef={listRef}
        segments={segments}
        speakers={speakers}
        rsmlSettings={rsmlSettings}
        activeId={activeId}
        live={live}
        register={register}
        readOnly={readOnly}
        marks={marks}
        flaggedOnly={flaggedOnly}
        playhead={playhead}
        handlers={handlers}
        onAddFirst={addFirstSegment}
        setup={canImport ? <TranscriptSetup importer={importer} /> : null}
      />
      <div className="editor-bottom">
        <WaveformPanel
          status={status}
          containerRef={containerRef}
          playerRef={playerRef}
          playhead={playhead}
          segments={segments}
          readOnly={readOnly}
          looping={looping}
          speed={preferences.speed}
          zoom={preferences.zoom}
          onToggleLoop={() => setLooping(!looping)}
          onSplit={splitAtPlayhead}
          onSpeed={setSpeed}
          onZoom={(zoom) => updatePreferences({ zoom })}
        />
        <div className="editor-foot">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            title="Keyboard shortcuts (Ctrl+/)"
            onClick={() => setModal({ kind: "shortcuts" })}
          >
            <i className="bi bi-keyboard" /> Shortcuts
          </button>
          <EditorStatus
            segments={segments}
            readOnly={readOnly}
            marks={marks}
            flaggedOnly={flaggedOnly}
            saveState={autosave.state}
            issues={project.rsmlEnabled ? issues : null}
            onVerifyAll={(verified) => void actions.verifyAll(verified)}
            onToggleFlagged={toggleFlaggedOnly}
            onJumpToIssue={jumpToIssue}
          />
          <span className="flex-spacer" />
          <ViewControls
            rsml={project.rsmlEnabled}
            renderMode={preferences.renderMode}
            hideDisfluencies={preferences.hideDisfluencies}
            fontSize={preferences.fontSize}
            onRenderMode={(renderMode) => updatePreferences({ renderMode })}
            onHideDisfluencies={(hideDisfluencies) => updatePreferences({ hideDisfluencies })}
            onFontSize={(fontSize) => updatePreferences({ fontSize })}
          />
          {project.rsmlEnabled ? (
            <DownloadRsmlButton taskId={task.id} taskName={task.name} flush={autosave.flush} />
          ) : null}
        </div>
      </div>
      {modal?.kind === "shortcuts" ? (
        <ShortcutsModal navigation={project.navigationButtons} onClose={closeModal} />
      ) : null}
      {modal?.kind === "info" ? (
        <TaskInfoModal
          task={task}
          onSave={readOnly ? undefined : saveMetadata}
          onClose={closeModal}
        />
      ) : null}
      {modal?.kind === "history" ? <HistoryDrawer taskId={task.id} onClose={closeModal} /> : null}
      {modal?.kind === "settings" ? (
        <SettingsDrawer
          rsml={project.rsmlEnabled}
          projectId={project.id}
          canEditTags={project.access === "manage"}
          speakers={speakers}
          defaults={defaults}
          projectDefaults={project}
          tagOverrides={project.tagOverrides}
          onDefaults={(patch) => void saveDefaults(patch)}
          readOnly={readOnly}
          importer={canImport ? importer : null}
          onInsights={() => setModal({ kind: "insights" })}
          onAdd={() => openSpeakerModal(null, null)}
          onEdit={(speaker) => openSpeakerModal(speaker, null)}
          onRemove={(speaker) => void actions.removeSpeaker(speaker.id)}
          onFill={(speaker) => void actions.fillUnassigned(speaker.id)}
          onClose={closeModal}
        />
      ) : null}
      {modal?.kind === "insights" ? (
        <InsightsModal
          segments={segments}
          tagOverrides={project.tagOverrides}
          onClose={closeModal}
        />
      ) : null}
      {modal?.kind === "speaker" ? (
        <SpeakerModal
          speaker={modal.speaker}
          languages={modal.languages}
          onClose={closeModal}
          onSave={(input) => {
            const { speaker, forSegmentId } = modal;
            setModal(null);
            if (speaker) {
              void actions.updateSpeaker(speaker.id, input);
              return;
            }
            void actions.createSpeaker(input).then((created) => {
              if (created && forSegmentId) autosave.edit(forSegmentId, { speakerId: created.id });
            });
          }}
        />
      ) : null}
      {flagTarget ? (
        <FlagModal
          segment={flagTarget}
          onClose={closeModal}
          onSave={(flag) => {
            setModal(null);
            autosave.edit(flagTarget.id, flag);
          }}
        />
      ) : null}
    </div>
  );
}
