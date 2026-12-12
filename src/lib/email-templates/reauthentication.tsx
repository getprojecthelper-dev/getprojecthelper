import * as React from 'react'
import { BrandHeader } from "./brand-header";
import { authEmailStyles } from './auth-styles'
const { main, container, h1, text, footer, codeStyle } = authEmailStyles

import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from '@react-email/components'

interface ReauthenticationEmailProps {
  token: string
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your verification code</Preview>
    <Body style={main}>
      <Container style={container}>
        <BrandHeader />
        <Heading style={h1}>Confirm it’s you</Heading>
        <Text style={text}>A verification code was requested to confirm your identity for an account action. Enter it on the Get Project helper screen where you started.</Text>
        <Text style={codeStyle}>{token}</Text>
        <Text style={footer}>
          This code expires 10 minutes after it was sent and can be used once. If you didn’t request it, you can ignore this email. Enter the code only on Get Project helper and never share it with anyone.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default ReauthenticationEmail

