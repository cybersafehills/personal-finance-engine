import { AuthStage } from "../../../../components/auth/AuthStage";
import { NewPasswordForm } from "./NewPasswordForm";

export default function ResetPasswordConfirmPage() {
  return (
    <AuthStage
      title="Choose a new password."
      pose="guide"
      line="Pick one you don’t use anywhere else."
    >
      <NewPasswordForm />
    </AuthStage>
  );
}
