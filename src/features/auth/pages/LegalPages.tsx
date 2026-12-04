import { authConfig } from '../../../../auth.config.js'
import { AuthLayout } from '../components/AuthLayout.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Card, CardHeader, CardTitle } from '../components/ui/card.tsx'

// 자리만 만든 화면이다. 서비스를 공개하기 전에 실제 문구로 교체한다.

function LegalPage({ title }: { title: string }) {
  return (
    <AuthLayout wide>
      <Card>
        <CardHeader>
          <CardTitle>
            {authConfig.serviceName} {title}
          </CardTitle>
        </CardHeader>
        <Alert>{title} 내용을 준비하고 있습니다.</Alert>
      </Card>
    </AuthLayout>
  )
}

export function TermsPage() {
  return <LegalPage title="이용약관" />
}

export function PrivacyPage() {
  return <LegalPage title="개인정보 처리방침" />
}
