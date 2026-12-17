import { beforeEach, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PricingPage } from '../src/desktop/PricingPage';
import { formatYuan, priceCatalog } from '../src/desktop/pricing-data';

beforeEach(() => { render(<MemoryRouter><PricingPage/></MemoryRouter>); });

function change(label:string, value:string) {
  fireEvent.change(screen.getByLabelText(label), { target:{ value } });
}
function search(value:string) { change('搜索模型', value); }
function row(name:RegExp) { return within(screen.getByRole('row', { name })); }

it('显示公开报价来源，保留联系入口，可搜索、清空和筛选模型', () => {
  expect(screen.getByText(priceCatalog.source)).toBeVisible();
  expect(screen.getByText(/HOOKSAI/)).toHaveTextContent(priceCatalog.date);
  expect(screen.getByRole('link', { name:'扫码联系客服' })).toHaveAttribute('href','/contact');
  expect(screen.getByRole('status')).toHaveTextContent(String(new Set(priceCatalog.prices.map(r=>r.model)).size));
  search('WAN 3.0 K');
  expect(screen.getByRole('heading', { level:2 })).toHaveTextContent('wan-3.0-k');
  fireEvent.click(screen.getByRole('button', { name:'图片' }));
  expect(screen.getByRole('status')).toHaveTextContent('未找到');
  fireEvent.click(screen.getByRole('button', { name:'重置' }));
  expect(screen.getByLabelText('搜索模型')).toHaveValue('');
  change('计价单位','million_tokens');
  expect(screen.getByLabelText('计费 Token 数')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name:'图片' }));
  expect(screen.getByLabelText('计价单位')).toHaveValue('all');
  expect(screen.getByLabelText('生成张数')).toBeVisible();
});

it('保留倍率线路说明，分开核算输出与参考视频，输入价未单列与零元有区别', () => {
  search('doubao-seedance-2-0-260128');
  expect(screen.getByText(/倍率线路/)).toHaveTextContent('doubao');
  search('doubao-seedance-2-5');
  fireEvent.click(screen.getByText('doubao-seedance-2-5', { selector:'strong' }));
  change('输出秒数','5');
  change('参考视频总秒数','3.5');
  expect(row(/720p/).getByText(formatYuan(3.58))).toBeVisible();
  search('happywan-k');
  change('参考视频总秒数','6');
  expect(row(/480p/).getByText(formatYuan(0))).toBeVisible();
  expect(row(/480p/).getByText(formatYuan(1.25))).toBeVisible();
  search('kling-3.0-pro');
  expect(screen.queryByLabelText('参考视频总秒数')).toBeNull();
  expect(row(/有声/).getByText(formatYuan(3))).toBeVisible();
  expect(row(/无声/).getByText(formatYuan(2))).toBeVisible();
  search('doubao-seedance-2-5-flash-261115');
  expect(screen.getByText(/不另计参考视频时长/)).toBeVisible();
  expect(screen.queryByLabelText('参考视频总秒数')).toBeNull();
  expect(row(/720p.*有参考视频/).getByText(formatYuan(6))).toBeVisible();
});

it('参考秒数按线路向上取整，输入价冲突时不给出确定合计', () => {
  search('wan-3.0-k');
  expect(screen.getByText(/0\.065/)).toHaveTextContent('480p');
  expect(row(/480p/).getByText(formatYuan(1.2))).toBeVisible();
  change('参考视频总秒数','2.1');
  expect(row(/480p/).getByText('请核价')).toBeVisible();
  expect(row(/720p/).getByText(formatYuan(3.12))).toBeVisible();
  change('参考视频总秒数','-1');
  expect(screen.getByRole('alert')).toBeVisible();
  expect(row(/720p/).getByText('—')).toBeVisible();
});

it('按百万 Token 和按张分别计算，输入非法时不报价', () => {
  search('seedance-2.5-g-token');
  change('计费 Token 数','250000');
  expect(row(/480p.*无参考视频/).getByText(formatYuan(10.15))).toBeVisible();
  expect(row(/480p.*有参考视频/).getByText(formatYuan(6.09))).toBeVisible();
  search('ideogram-4.5');
  change('生成张数','3');
  expect(screen.getByText(formatYuan(1.5))).toBeVisible();
  change('生成张数','1.5');
  expect(screen.getByRole('alert')).toBeVisible();
  expect(screen.queryByText(formatYuan(1.5))).toBeNull();
});
