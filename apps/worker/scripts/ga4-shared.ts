export async function oauthToken(): Promise<string> {
  const supplied = Bun.env.GA4_ACCESS_TOKEN?.trim();
  if (supplied) return supplied;

  const proc = Bun.spawn(["gcloud", "auth", "application-default", "print-access-token"], {
    stdout: "pipe",
    stderr: "ignore",
  });
  const [status, stdout] = await Promise.all([proc.exited, new Response(proc.stdout).text()]);
  if (status !== 0 || !stdout.trim()) {
    throw new Error(
      `No Google Analytics read token. Set GA4_ACCESS_TOKEN or configure gcloud ADC.`,
    );
  }
  return stdout.trim();
}

export function signupFunnel() {
  const signupClick = {
    funnelEventFilter: {
      eventName: "member_link",
      funnelParameterFilterExpression: {
        funnelParameterFilter: {
          eventParameterName: "member_target",
          stringFilter: { matchType: "EXACT", value: "signup" },
        },
      },
    },
  };
  return {
    isOpenFunnel: false,
    steps: [
      {
        name: "Campaign session",
        filterExpression: { funnelEventFilter: { eventName: "session_start" } },
      },
      { name: "Clicked signup", filterExpression: signupClick },
      {
        name: "Completed signup",
        filterExpression: { funnelEventFilter: { eventName: "sign_up" } },
      },
      { name: "Logged in", filterExpression: { funnelEventFilter: { eventName: "login" } } },
    ],
  };
}
