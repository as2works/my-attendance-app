import React from 'react';
import { adminManualHref, GENERAL_MANUAL_PATH } from '../../services/manualPath';
import {
  AdminManualShell,
  CheckList,
  DocGoals,
  PageHero,
  ProcedureSteps,
  RelatedLinks,
  StepCard,
  WarnBox,
} from './generalShared';

const AdminManualNomination: React.FC = () => (
  <AdminManualShell slug="nomination" pageTitle="プライベートレッスンの指名">
    <PageHero
      badge="毎日の作業"
      title={
        <>
          確認・消込のマスから
          <br />
          <span className="bg-gradient-to-r from-teal-700 to-sky-700 bg-clip-text text-transparent">
            指名（指）をつける
          </span>
        </>
      }
      lead={
        <>
          プライベートレッスンの予約が決まったら、出勤予定を「指」に変えます。
          <br />
          付ける・戻すのは管理者パネルだけです。メンバー自身では変えられません。
        </>
      }
    />

    <DocGoals
      items={[
        '指／指AM／指PM の意味を区別する',
        '確認・消込のセルから指名する／戻す',
        '寮グループでは宿泊チェックも一緒に扱う',
        'メンバーは指名日を触れない運用を守る',
      ]}
    />

    <div className="space-y-8 sm:space-y-10">
      <StepCard>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          記号の意味
        </h2>
        <p className="mt-3 text-base font-medium leading-relaxed text-slate-700">
          どれも「出勤する」かつ「指名が確定した」印です。色は〇系と同じ緑です。
        </p>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            { s: '指', l: '終日出勤の指名' },
            { s: '指AM', l: '午前だけ出勤で、それが指名' },
            { s: '指PM', l: '午後だけ出勤で、それが指名' },
          ].map((x) => (
            <div
              key={x.s}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-center"
            >
              <div className="font-display text-lg font-extrabold text-emerald-800">{x.s}</div>
              <div className="mt-1 text-[11px] font-bold text-emerald-900/80">{x.l}</div>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <WarnBox>
            終日出勤で「午前のコマだけ指名」でも、記号は
            <strong className="mx-1 text-slate-900">指</strong>
            です（指AMではありません）。
            <br />
            指AM／指PMは、「その半日出勤そのものが指名」のときだけ使います。
          </WarnBox>
        </div>
      </StepCard>

      <StepCard emphasize>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          付け方（確認・消込）
        </h2>
        <ProcedureSteps
          steps={[
            {
              title: '左メニュー「確認・消込」を開く',
              body: '「全員」でも、個別グループでも付けられます。対象の人・日付のマスを探します。',
            },
            {
              title: '対象のマス（〇や×など）をクリックする',
              body: '指名変更のパネルが開きます。未入力のマスもクリックできます。',
            },
            {
              title: '指／指AM／指PM を選ぶ',
              body: '確認メッセージで名前と日付を確かめて「OK」します。履歴には「管理者が…変更しました」と残ります（未消込）。',
            },
            {
              title: '寮グループなら、必要に応じて「宿泊する」も付ける',
              body: 'パネル内の宿泊チェックで、指名と同じ保存で宿泊ON/OFFできます。すでに指名の日で宿泊だけ変えるときは「宿泊のみ保存」もあります。',
            },
          ]}
        />
      </StepCard>

      <StepCard>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          戻し方
        </h2>
        <ProcedureSteps
          steps={[
            {
              title: 'すでに「指」系のマスをクリックする',
              body: 'パネルで「指名を戻す…」を選びます。',
            },
            {
              title: '戻す先（〇／×／△／AM／PM／未入力）を選ぶ',
              body: '確認して保存します。急な用事で外すときも、メンバー本人ではなく役職側で戻します。',
            },
          ]}
        />
      </StepCard>

      <StepCard>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          メンバー側で起きること
        </h2>
        <ul className="mt-3 space-y-2 text-base font-medium leading-relaxed text-slate-700">
          <li>・一覧には「指」などと表示されます（自分では選べません）</li>
          <li>・編集画面では、指名の日は変更不可と出て触れません</li>
          <li>
            ・変更が必要なときは役職に相談する運用です。説明は
            <a
              href={GENERAL_MANUAL_PATH}
              className="mx-1 font-bold text-teal-700 underline decoration-teal-300 underline-offset-2"
            >
              みなさん向けガイド
            </a>
            の一覧・困ったときにも短く書いてあります
          </li>
        </ul>
        <div className="mt-4">
          <WarnBox>
            「一般画面へ」から本人の予定を開いても、指名日はメンバーと同じくロックされています。
            <br />
            指名の付け外しは、必ず管理者の「確認・消込」から行ってください。
          </WarnBox>
        </div>
      </StepCard>

      <StepCard>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          出勤人数・CSV
        </h2>
        <ul className="mt-3 space-y-2 text-base font-medium leading-relaxed text-slate-700">
          <li>
            ・出勤人数の合計には、指／指AM／指PMも
            <strong className="text-slate-900">含めます</strong>
            （〇／AM／PMと同じ扱い）
          </li>
          <li>
            ・CSV出力のマスにも
            <strong className="text-slate-900">指</strong>
            などのまま出ます。別表への取り込み側で読める前提です
          </li>
        </ul>
      </StepCard>

      <StepCard>
        <h2 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          やることチェック
        </h2>
        <div className="mt-4">
          <CheckList
            items={[
              '予約が決まったら、確認・消込で対象日を指系に変えた',
              '終日指名と半日指名（指AM／指PM）を取り違えていない',
              '寮なら宿泊の要否もパネルで合わせた',
              '外す・直すときは役職側で戻し、メンバー任せにしない',
            ]}
          />
        </div>
      </StepCard>
    </div>

    <RelatedLinks
      items={[
        { href: adminManualHref('daily'), label: '毎日の確認と消込' },
        { href: adminManualHref('csv'), label: '出勤CSVを出す' },
        { href: adminManualHref('faq'), label: '困ったとき' },
      ]}
    />
  </AdminManualShell>
);

export default AdminManualNomination;
