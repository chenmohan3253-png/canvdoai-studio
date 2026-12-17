import {fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {newNode, type StudioAsset} from '../src/desktop/canvas-model';
import DramaReviewPlayer from '../src/desktop/DramaReviewPlayer';

function fixture() {
  const shots = ['海边', '船舱', '码头'].map(label => {
    const node = newNode('videoGenerate');
    node.data.label = label;
    node.data.versions = ['a', 'b'].map(key => ({
      id: label + key, assetId: label + key, fingerprint: key, createdAt: '',
    }));
    node.data.selectedVersion = label + 'a';
    return node;
  });
  const assets: StudioAsset[] = shots.flatMap(node => node.data.versions.map(version => ({
    id: version.assetId, name: version.assetId, url: '/' + version.assetId + '.mp4',
    kind: 'video' as const, createdAt: '', origin: {module: 'canvas' as const, projectId: 'test'},
  })));
  return {shots, assets, onNote: vi.fn().mockResolvedValue(undefined), onDirty: vi.fn(), pendingIds: [shots[1].id], disabled: false};
}

afterEach(() => vi.restoreAllMocks());

describe('单集连播及时间点反馈', () => {
  it('按传入顺序连播，采用版可早于最新候选，末镜结束后停止', () => {
    const props = fixture();
    render(<DramaReviewPlayer {...props}/>);
    const first = screen.getByLabelText('海边');
    expect(first).toHaveAttribute('src', '/海边a.mp4');
    fireEvent.ended(first);
    expect(screen.getByText(/待复核 · 请核对/)).toBeInTheDocument();
    expect(screen.getByLabelText('船舱')).toHaveAttribute('autoplay');
    fireEvent.ended(screen.getByLabelText('船舱'));
    fireEvent.ended(screen.getByLabelText('码头'));
    expect(screen.getByText(/已播至末镜/)).toBeInTheDocument();
    expect(screen.getByRole('button', {name: '下一镜'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name: '从头连播'}));
    expect(screen.getByLabelText('海边')).toHaveAttribute('autoplay');
  });

  it('缺片时暂停，不回退到其他版本，可以点选后续镜头', () => {
    const props = fixture();
    props.assets = props.assets.filter(asset => asset.id !== '船舱a');
    render(<DramaReviewPlayer {...props}/>);
    fireEvent.ended(screen.getByLabelText('海边'));
    expect(screen.getByRole('status')).toHaveTextContent('采用版文件缺失');
    expect(screen.queryByLabelText('船舱')).toBeNull();
    fireEvent.change(screen.getByRole('combobox'), {target: {value: props.shots[2].id}});
    expect(screen.getByLabelText('码头')).toHaveAttribute('src', '/码头a.mp4');
  });

  it('固定标记瞬间，保留保存失败的草稿，按版本和节点提交', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const props = fixture();
    props.onNote.mockRejectedValueOnce(new Error('保存冲突'));
    render(<DramaReviewPlayer {...props}/>);
    const video = screen.getByLabelText('海边') as HTMLVideoElement;
    video.currentTime = 1.25;
    fireEvent.click(screen.getByText('标记当前时间'));
    expect(props.onDirty).toHaveBeenCalledWith(true);
    video.currentTime = 4;
    fireEvent.change(screen.getByRole('textbox'), {target: {value: ' 动作不连贯 '}});
    fireEvent.click(screen.getByText('保存反馈'));
    expect(await screen.findByRole('alert')).toHaveTextContent('保存冲突');
    expect(props.onDirty).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox')).toHaveValue(' 动作不连贯 ');
    fireEvent.click(screen.getByText('保存反馈'));
    await screen.findByText('标记当前时间');
    expect(props.onDirty.mock.calls).toEqual([[true],[false]]);
    expect(props.onNote).toHaveBeenLastCalledWith(props.shots[0].id, '海边a', 1.25, '动作不连贯');
  });

  it('换版后禁止将原先的标记提交给新视频', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const props = fixture();
    const ui = render(<DramaReviewPlayer {...props}/>);
    fireEvent.click(screen.getByText('标记当前时间'));
    fireEvent.change(screen.getByRole('textbox'), {target: {value: '需要对齐口型'}});
    props.shots[0].data.selectedVersion = '海边b';
    ui.rerender(<DramaReviewPlayer {...props}/>);
    expect(screen.getByLabelText('海边')).toHaveAttribute('src', '/海边b.mp4');
    expect(screen.getByText('保存反馈')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('采用版已变更');
    expect(props.onNote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('取消'));
    expect(props.onDirty.mock.calls).toEqual([[true],[false]]);
  });

  it('所有镜头被移除后仍可复制批注并取消草稿', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const props = fixture();
    const ui = render(<DramaReviewPlayer {...props}/>);
    fireEvent.click(screen.getByText('标记当前时间'));
    fireEvent.change(screen.getByRole('textbox'), {target: {value: '补环境声'}});
    ui.rerender(<DramaReviewPlayer {...props} shots={[]}/>);
    expect(screen.getByRole('textbox')).toHaveValue('补环境声');
    expect(screen.getByText('保存反馈')).toBeDisabled();
    fireEvent.click(screen.getByText('取消'));
    expect(props.onDirty.mock.calls).toEqual([[true],[false]]);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
