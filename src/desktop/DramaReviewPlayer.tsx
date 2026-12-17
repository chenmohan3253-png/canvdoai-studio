import {useRef, useState} from 'react';
import {MessageSquarePlus, RotateCcw, SkipBack, SkipForward} from 'lucide-react';
import type {CanvasNode, StudioAsset} from './canvas-model';
import './drama-review-player.css';

interface ReviewProps {
  shots: CanvasNode[];
  assets: StudioAsset[];
  onNote: (nodeId: string, versionId: string, seconds: number, note: string) => Promise<void>;
  onDirty?: (dirty: boolean) => void;
  pendingIds: string[];
  disabled: boolean;
}

function reviewClips({shots, assets, pendingIds}: ReviewProps) {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const pending = new Set(pendingIds);
  return shots.map(({id, data}, index) => {
    const versionIndex = data.versions.findIndex(version => version.id === data.selectedVersion);
    const version = data.versions[versionIndex];
    const asset = version && byId.get(version.assetId);
    const url = asset?.kind === 'video' && asset.libraryScope !== 'shared' ? asset.url : undefined;
    const title = [data.assetContext?.shotId, data.label].filter(Boolean).join(' · ') || '镜头 ' + (index + 1);
    const missing = !data.selectedVersion ? '尚未采用视频' : !url ? '采用版文件缺失' : '';
    return {
      id, title, url, missing, versionId: version?.id, pending: pending.has(id),
      key: JSON.stringify([id, version?.id, version?.assetId, url]),
      status: missing || '采用版 ' + (versionIndex + 1),
    };
  });
}

type Clip = ReturnType<typeof reviewClips>[number];

interface NoteDraft {
  clip: Clip;
  seconds: number;
  text: string;
}

export default function DramaReviewPlayer(props: ReviewProps) {
  const clips = reviewClips(props);
  const [selection, setSelection] = useState<{id: string; playKey?: string}>();
  const [draft, setDraft] = useState<NoteDraft>();
  const [saving, setSaving] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [endedKey, setEndedKey] = useState('');
  const [failedKey, setFailedKey] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const index = Math.max(0, clips.findIndex(clip => clip.id === selection?.id));
  const clip = clips[index] ?? draft?.clip;
  if (!clip) return <p className="drama-review-empty">添加视频镜头后可以按剪辑顺序连播。</p>;
  const changed = draft && draft.clip.key !== clips[index]?.key;
  const failed = failedKey === clip.key;
  const locked = !!draft || saving;

  function playShot(target: Clip) {
    if (locked || !target) return;
    setEndedKey('');
    setFailedKey('');
    if (target.key === clip.key && video.current) {
      if (failed) video.current.load();
      video.current.currentTime = 0;
      void video.current.play().catch(() => { /* Native playback controls stay available. */ });
    } else {
      setSelection({id: target.id, playKey: target.url ? target.key : undefined});
    }
  }

  function markTime() {
    const player = video.current;
    if (!player || !clip.versionId || locked) return;
    player.pause();
    setNoteError('');
    setDraft({clip, seconds: player.currentTime, text: ''});
    props.onDirty?.(true);
  }

  function closeDraft() {
    setDraft(undefined);
    props.onDirty?.(false);
  }

  async function saveNote() {
    if (!draft?.clip.versionId || changed || !draft.text.trim() || saving || props.disabled) return;
    setSaving(true);
    setNoteError('');
    try {
      await props.onNote(draft.clip.id, draft.clip.versionId, draft.seconds, draft.text.trim());
      closeDraft();
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  return <section className="drama-review" aria-label="镜头连播">
    <div className="drama-review-controls">
      <button type="button" aria-label="从头连播" title="从头连播" disabled={locked} onClick={() => playShot(clips[0])}>
        <RotateCcw size={15}/> 从头连播
      </button>
      <button type="button" aria-label="上一镜" title="上一镜" disabled={locked || !index} onClick={() => playShot(clips[index - 1])}><SkipBack size={15}/></button>
      <select aria-label="选择播放镜头" value={clip.id} disabled={locked} onChange={event => playShot(clips[event.target.selectedIndex])}>
        {clips.map((item, i) => <option value={item.id} key={item.id}>
          {i + 1} / {clips.length}　{item.title} · {item.status}{item.pending && ' · 待复核'}
        </option>)}
      </select>
      <button type="button" aria-label="下一镜" title="下一镜" disabled={locked || index === clips.length - 1} onClick={() => playShot(clips[index + 1])}><SkipForward size={15}/></button>
    </div>
    <div className="drama-review-screen">
      {clip.url ? <video key={clip.key} ref={video} src={clip.url} aria-label={clip.title} playsInline controls preload="metadata"
        autoPlay={selection?.playKey === clip.key}
        onError={() => setFailedKey(clip.key)}
        onPlaying={() => { setEndedKey(''); setFailedKey(''); }}
        onEnded={() => {
          if (locked) return;
          if (index + 1 < clips.length) playShot(clips[index + 1]);
          else setEndedKey(clip.key);
        }}/>
        : <span role="status">{clip.missing}，连播已暂停</span>}
      {clip.pending && <span className="drama-review-pending">待复核 · 请核对当前版本</span>}
    </div>
    {failed && <div role="alert">视频无法播放，请检查采用版文件或重新选择镜头。</div>}
    <div className="drama-review-caption">
      <span aria-live="polite">{endedKey === clip.key && '已播至末镜 · '}{clip.title} · {clip.status}</span>
      {!draft && <button type="button" disabled={props.disabled || !clip.url || failed} onClick={markTime}><MessageSquarePlus size={15}/> 标记当前时间</button>}
    </div>
    {draft && <div className="drama-review-note">
      <label>镜内 {draft.seconds.toFixed(2)} 秒 · {draft.clip.title} · {draft.clip.status}
        <textarea autoFocus rows={2} maxLength={500} disabled={saving} placeholder="记录动作、衔接或声音问题"
          value={draft.text} onChange={event => setDraft({...draft, text: event.target.value})}/>
      </label>
      {changed && <div role="alert">镜头或采用版已变更。请复制草稿，取消后在对应版本重新标记。</div>}
      {noteError && <div role="alert">{noteError}</div>}
      <div>
        <button type="button" disabled={saving} onClick={closeDraft}>取消</button>
        <button type="button" className="primary" disabled={props.disabled || saving || changed || !draft.text.trim()} onClick={saveNote}>{saving ? '保存中…' : '保存反馈'}</button>
      </div>
    </div>}
  </section>;
}
