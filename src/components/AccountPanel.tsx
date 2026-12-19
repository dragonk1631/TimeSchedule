import { Check, Crown, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { useState } from 'react';
import { PLAN_DEFINITIONS, PLAN_ORDER, type PlanTier } from '../config/plans.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface AccountPanelProps {
  onMessage: (msg: string) => void;
}

export function AccountPanel({ onMessage }: AccountPanelProps) {
  const { user, paywallEnabled, authProvider, storageProvider, signInLocal, signOut, setPlanTier } =
    useAuth();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');

  const isGuest = user.provider === 'guest';

  const handleLocalSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    signInLocal(email, displayName);
    setEmail('');
    setDisplayName('');
    onMessage('로컬 체험 계정으로 전환했습니다. 계정별로 일정 데이터가 분리 저장됩니다.');
  };

  const handleSelectPlan = (tier: PlanTier) => {
    setPlanTier(tier);
    onMessage(
      `플랜 상태가 '${PLAN_DEFINITIONS[tier].name}'(으)로 전환되었습니다. (실제 결제는 연동 전 미리보기)`,
    );
  };

  return (
    <>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <UserRound size={16} /> 계정 상태
          </h2>
          <span className={`badge ${paywallEnabled ? 'badge-warn' : 'badge-primary'}`}>
            {paywallEnabled ? '유료 제한 ON' : '전체 무료 체험'}
          </span>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong style={{ color: 'var(--text)' }}>{user.displayName}</strong>
            {user.email && ` (${user.email})`}
            <div style={{ fontSize: 11, marginTop: 2 }}>
              인증: {authProvider} · 저장소: {storageProvider}
            </div>
          </div>
          {!isGuest && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                signOut();
                onMessage('게스트(로컬) 모드로 돌아왔습니다.');
              }}
            >
              <LogOut size={13} /> 로그아웃
            </button>
          )}
        </div>

        {isGuest && (
          <form
            onSubmit={handleLocalSignIn}
            style={{
              borderTop: '1px dashed var(--border)',
              paddingTop: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>
              향후 회원가입·로그인 전환 전, 이메일별 데이터 분리 저장을 미리 테스트할 수 있습니다.
            </div>
            <div className="grid-2">
              <input
                type="email"
                className="input"
                required
                placeholder="이메일 (테스트용)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <input
                className="input"
                placeholder="표시 이름 (선택)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              로컬 계정으로 시작 (서버 전송 없음)
            </button>
          </form>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Crown size={16} /> 요금제 구조 (수익화 준비)
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>
          현재는 개발·테스트 기간으로 모든 기능이 열려 있으며, 출시 시 <code>VITE_ENABLE_PAYWALL=true</code>로 전환해 과금 정책을 적용할 수 있습니다.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {PLAN_ORDER.map((tier) => {
            const plan = PLAN_DEFINITIONS[tier];
            const isCurrent = user.planTier === tier;
            return (
              <div
                key={tier}
                style={{
                  border: isCurrent ? '2px solid var(--primary)' : '1px solid var(--border)',
                  background: isCurrent ? 'var(--primary-bg)' : 'var(--surface)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{plan.name}</strong>
                    <span className={`badge ${tier === 'pro' ? 'badge-primary' : ''}`}>
                      {isCurrent ? '현재' : plan.badge}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
                    {plan.monthlyPriceLabel}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{plan.description}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                  {plan.highlights.map((item) => (
                    <span key={item} style={{ fontSize: 11, color: 'var(--text)' }}>
                      <Check size={11} style={{ verticalAlign: 'middle', color: 'var(--primary)' }} />{' '}
                      {item}
                    </span>
                  ))}
                </div>
                {!isCurrent && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 4 }}
                    onClick={() => handleSelectPlan(tier)}
                  >
                    이 플랜으로 전환 테스트
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="alert alert-info" style={{ fontSize: 11 }}>
        <ShieldCheck size={15} style={{ flexShrink: 0 }} />
        <span>
          <strong>개인정보 보호 안내:</strong> 장애인활동지원 이용자 정보는 민감정보에 해당할 수 있습니다. 현재 모든 데이터는 사용자 기기 내부에만 저장되며, 추후 클라우드 회원가입·유료 서비스 전환 시 암호화·동의 절차를 적용한 뒤 저장되도록 설계되었습니다.
        </span>
      </div>
    </>
  );
}
