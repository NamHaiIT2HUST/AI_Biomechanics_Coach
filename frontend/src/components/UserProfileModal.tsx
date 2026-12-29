"use client";

import { useEffect, useState } from "react";
import {
  changePassword,
  fitnessLevelLabels,
  fitnessLevelLabelsEn,
  trainingGoalLabels,
  trainingGoalLabelsEn,
  updateProfile,
  type FitnessLevel,
  type TrainingGoal,
  type User,
} from "../lib/auth";

type Props = {
  open: boolean;
  mode: "setup" | "edit";
  lang: "vi" | "en";
  user: User;
  onSaved: (updated: User) => void;
  onClose?: () => void;
};

const GOAL_OPTIONS: { id: TrainingGoal; descVi: string; descEn: string }[] = [
  { id: "technique", descVi: "Tối ưu độ sâu gối & trục lưng", descEn: "Optimize depth & torso posture" },
  { id: "strength", descVi: " Ổn định form ở mức tạ nặng", descEn: "Hold form under heavier loads" },
  { id: "mobility", descVi: "Mở biên độ hông & cổ chân", descEn: "Improve hip & ankle ROM" },
  { id: "hypertrophy", descVi: "Kiểm soát nhịp độ & biên độ cơ", descEn: "Control tempo & muscle tension" },
];

const NOTE_PRESETS_VI = ["Không có lưu ý", "Cổ chân hơi cứng", "Lưng dưới dễ mỏi", "Khớp gối nhạy cảm"];
const NOTE_PRESETS_EN = ["No limitations", "Stiff ankles", "Lower-back fatigue", "Sensitive knees"];

function computeBmiInfo(hCm: number | null, wKg: number | null, isEn: boolean) {
  if (!hCm || !wKg || hCm < 100 || wKg < 25) return null;
  const hM = hCm / 100;
  const bmi = wKg / (hM * hM);
  let tag = isEn ? "Balanced" : "Cân đối";
  let tone: "ok" | "warn" = "ok";
  if (bmi < 18.5) {
    tag = isEn ? "Lean" : "Mảnh khảnh";
    tone = "warn";
  } else if (bmi >= 25 && bmi < 30) {
    tag = isEn ? "Athletic / Heavy" : "Đầm người";
    tone = "warn";
  } else if (bmi >= 30) {
    tag = isEn ? "High load" : "Tải trọng cao";
    tone = "warn";
  }
  return { bmi: bmi.toFixed(1), tag, tone };
}

export function UserProfileModal({ open, mode, lang, user, onSaved, onClose }: Props) {
  const isEn = lang === "en";
  const isRequiredSetup = mode === "setup";

  const [tab, setTab] = useState<"profile" | "security">("profile");
  const [fullName, setFullName] = useState(user.full_name);
  const [heightCm, setHeightCm] = useState(user.height_cm != null ? String(user.height_cm) : "");
  const [weightKg, setWeightKg] = useState(user.weight_kg != null ? String(user.weight_kg) : "");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>(user.fitness_level);
  const [trainingGoal, setTrainingGoal] = useState<TrainingGoal>(user.training_goal || "technique");
  const [injuryNotes, setInjuryNotes] = useState(user.injury_notes || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab("profile");
    setFullName(user.full_name);
    setHeightCm(user.height_cm != null ? String(user.height_cm) : "");
    setWeightKg(user.weight_kg != null ? String(user.weight_kg) : "");
    setFitnessLevel(user.fitness_level);
    setTrainingGoal(user.training_goal || "technique");
    setInjuryNotes(user.injury_notes || "");
    setError(null);
    setNotice(null);
    setPwMsg(null);
    setCurPw("");
    setNewPw("");
  }, [open, user]);

  if (!open) return null;

  const parsedH = heightCm.trim() ? Number(heightCm) : null;
  const parsedW = weightKg.trim() ? Number(weightKg) : null;
  const bmiInfo = computeBmiInfo(
    parsedH && Number.isFinite(parsedH) ? parsedH : null,
    parsedW && Number.isFinite(parsedW) ? parsedW : null,
    isEn,
  );

  async function handleSubmitProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!fullName.trim()) {
      setError(isEn ? "Full name is required." : "Vui lòng nhập họ và tên.");
      return;
    }

    const hVal = heightCm.trim() ? Number(heightCm) : null;
    const wVal = weightKg.trim() ? Number(weightKg) : null;

    if (isRequiredSetup && (hVal == null || wVal == null)) {
      setError(
        isEn
          ? "Please enter your current height and weight to complete profile setup."
          : "Vui lòng nhập chiều cao và cân nặng hiện tại để hoàn tất hồ sơ.",
      );
      return;
    }
    if (hVal != null && (!Number.isFinite(hVal) || hVal < 100 || hVal > 250)) {
      setError(isEn ? "Height must be between 100 and 250 cm." : "Chiều cao cần nằm trong khoảng 100 – 250 cm.");
      return;
    }
    if (wVal != null && (!Number.isFinite(wVal) || wVal < 25 || wVal > 300)) {
      setError(isEn ? "Weight must be between 25 and 300 kg." : "Cân nặng cần nằm trong khoảng 25 – 300 kg.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProfile({
        full_name: fullName.trim(),
        height_cm: hVal,
        weight_kg: wVal,
        fitness_level: fitnessLevel,
        training_goal: trainingGoal,
        injury_notes: injuryNotes.trim() || null,
        profile_completed: true,
      });
      onSaved(updated);
      if (isRequiredSetup) {
        onClose?.();
      } else {
        setNotice(isEn ? "Profile saved successfully." : "Đã cập nhật hồ sơ thành công.");
        setTimeout(() => onClose?.(), 450);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Could not save profile." : "Không thể lưu hồ sơ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setSavingPw(true);
    try {
      await changePassword(curPw, newPw);
      setCurPw("");
      setNewPw("");
      setPwMsg({
        text: isEn ? "Password updated successfully." : "Đã đổi mật khẩu thành công.",
        ok: true,
      });
    } catch (err) {
      setPwMsg({
        text: err instanceof Error ? err.message : isEn ? "Could not update password." : "Không thể đổi mật khẩu.",
        ok: false,
      });
    } finally {
      setSavingPw(false);
    }
  }

  const presets = isEn ? NOTE_PRESETS_EN : NOTE_PRESETS_VI;
  const levelMap = isEn ? fitnessLevelLabelsEn : fitnessLevelLabels;
  const goalMap = isEn ? trainingGoalLabelsEn : trainingGoalLabels;

  return (
    <div
      className="onb-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prof-modal-title"
      onClick={() => {
        if (!isRequiredSetup && onClose) onClose();
      }}
    >
      <div className="onb-modal prof-modal" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-head">
          <div>
            <span className="overline">
              {isRequiredSetup
                ? isEn
                  ? "STEP 2/2 · REQUIRED PROFILE SETUP"
                  : "BƯỚC 2/2 · HOÀN THIỆN HỒ SƠ BẮT BUỘC"
                : isEn
                ? "ATHLETE PROFILE & SETTINGS"
                : "HỒ SƠ CÁ NHÂN & THỂ TRẠNG"}
            </span>
            <h2 id="prof-modal-title">
              {isRequiredSetup
                ? isEn
                  ? "Complete your physical profile"
                  : "Thiết lập thông số cơ thể của bạn"
                : isEn
                ? "Account & Physical Metrics"
                : "Chỉnh sửa hồ sơ tài khoản"}
            </h2>
            <p>
              {isRequiredSetup
                ? isEn
                  ? "Height, weight, and training goal help contextualize Squat biomechanics and AI Coach advice."
                  : "Chiều cao, cân nặng và mục tiêu giúp hệ thống cá nhân hóa theo dõi tiến độ & tư vấn từ HLV AI."
                : user.email}
            </p>
          </div>

          {!isRequiredSetup && onClose && (
            <button
              type="button"
              className="app-icon-btn"
              onClick={onClose}
              aria-label={isEn ? "Close" : "Đóng"}
              title={isEn ? "Close" : "Đóng"}
            >
              ✕
            </button>
          )}
        </div>

        {!isRequiredSetup && (
          <div className="v2-tab-bar prof-tabs">
            <button type="button" className={tab === "profile" ? "active" : ""} onClick={() => setTab("profile")}>
              {isEn ? "Physical Profile" : "Thông số & Mục tiêu"}
            </button>
            <button type="button" className={tab === "security" ? "active" : ""} onClick={() => setTab("security")}>
              {isEn ? "Change Password" : "Đổi mật khẩu"}
            </button>
          </div>
        )}

        {tab === "profile" ? (
          <form onSubmit={handleSubmitProfile} className="prof-form">
            <div className="prof-grid-3">
              <div className="auth-v2-field prof-span-full">
                <label htmlFor="pf-name">{isEn ? "Full name" : "Họ và tên"}</label>
                <input
                  id="pf-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                />
              </div>

              <div className="auth-v2-field">
                <label htmlFor="pf-height">
                  {isEn ? "Height (cm)" : "Chiều cao (cm)"} {isRequiredSetup ? "*" : ""}
                </label>
                <input
                  id="pf-height"
                  type="number"
                  required={isRequiredSetup}
                  min={100}
                  max={250}
                  step="0.5"
                  placeholder="172"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                />
              </div>

              <div className="auth-v2-field">
                <label htmlFor="pf-weight">
                  {isEn ? "Current weight (kg)" : "Cân nặng hiện tại (kg)"} {isRequiredSetup ? "*" : ""}
                </label>
                <input
                  id="pf-weight"
                  type="number"
                  required={isRequiredSetup}
                  min={25}
                  max={300}
                  step="0.1"
                  placeholder="68.5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                />
              </div>

              <div className="prof-bmi-box">
                <span>{isEn ? "BODY INDEX (BMI)" : "CHỈ SỐ CƠ THỂ (BMI)"}</span>
                {bmiInfo ? (
                  <div className="prof-bmi-val">
                    <strong>{bmiInfo.bmi}</strong>
                    <em className={`v2-pill ${bmiInfo.tone}`}>{bmiInfo.tag}</em>
                  </div>
                ) : (
                  <small>{isEn ? "Enter height & weight" : "Nhập chiều cao & cân nặng"}</small>
                )}
              </div>
            </div>

            {user.role !== "admin" && (
              <>
                <div className="prof-section">
                  <span className="prof-label">{isEn ? "Training Experience" : "Trình độ tập luyện"}</span>
                  <div className="prof-level-pills">
                    {(["beginner", "intermediate", "advanced"] as FitnessLevel[]).map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        className={`prof-choice-pill ${fitnessLevel === lv ? "active" : ""}`}
                        onClick={() => setFitnessLevel(lv)}
                      >
                        {levelMap[lv]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="prof-section">
                  <span className="prof-label">{isEn ? "Primary Squat Goal" : "Mục tiêu ưu tiên"}</span>
                  <div className="prof-goal-grid">
                    {GOAL_OPTIONS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className={`prof-goal-card ${trainingGoal === g.id ? "active" : ""}`}
                        onClick={() => setTrainingGoal(g.id)}
                      >
                        <strong>{goalMap[g.id]}</strong>
                        <small>{isEn ? g.descEn : g.descVi}</small>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="prof-section">
                  <label htmlFor="pf-notes" className="prof-label">
                    {isEn ? "Mobility / Joint Notes (optional)" : "Lưu ý cơ xương khớp (tùy chọn)"}
                  </label>
                  <div className="prof-preset-row">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`prof-preset-chip ${injuryNotes === preset ? "active" : ""}`}
                        onClick={() => setInjuryNotes(injuryNotes === preset ? "" : preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    id="pf-notes"
                    type="text"
                    className="prof-note-input"
                    maxLength={200}
                    placeholder={
                      isEn
                        ? "e.g., Limited left ankle dorsiflexion, prefer high-bar squat..."
                        : "VD: Cổ chân trái hơi cứng, hay tập Goblet / High-bar Squat..."
                    }
                    value={injuryNotes}
                    onChange={(e) => setInjuryNotes(e.target.value)}
                  />
                </div>
              </>
            )}

            {error && <div className="app-alert-error">{error}</div>}
            {notice && <div className="prof-ok-banner">✓ {notice}</div>}

            <div className="onb-footer">
              {!isRequiredSetup && onClose ? (
                <button type="button" className="app-btn-ghost" onClick={onClose}>
                  {isEn ? "Cancel" : "Đóng"}
                </button>
              ) : (
                <small className="prof-req-hint">
                  {isEn ? "* You can update these metrics anytime from the left sidebar." : "* Bạn có thể cập nhật lại bất cứ lúc nào ở góc trái Sidebar."}
                </small>
              )}
              <button type="submit" className="app-btn-primary" disabled={saving}>
                {saving
                  ? isEn
                    ? "Saving..."
                    : "Đang lưu..."
                  : isRequiredSetup
                  ? isEn
                    ? "Complete & Enter Workspace →"
                    : "Hoàn tất & Vào không gian tập →"
                  : isEn
                  ? "Save Profile"
                  : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitPassword} className="prof-form">
            <div className="auth-v2-field">
              <label htmlFor="pf-curpw">{isEn ? "Current password" : "Mật khẩu hiện tại"}</label>
              <input
                id="pf-curpw"
                type="password"
                required
                placeholder="••••••••"
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
              />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="pf-newpw">{isEn ? "New password (≥ 6 characters)" : "Mật khẩu mới (tối thiểu 6 ký tự)"}</label>
              <input
                id="pf-newpw"
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
              />
            </div>
            {pwMsg && (
              <div className={pwMsg.ok ? "prof-ok-banner" : "app-alert-error"}>
                {pwMsg.ok ? `✓ ${pwMsg.text}` : pwMsg.text}
              </div>
            )}
            <div className="onb-footer">
              <button type="button" className="app-btn-ghost" onClick={() => onClose?.()}>
                {isEn ? "Close" : "Đóng"}
              </button>
              <button type="submit" className="app-btn-primary" disabled={savingPw}>
                {savingPw ? (isEn ? "Updating..." : "Đang đổi...") : isEn ? "Update Password" : "Cập nhật mật khẩu"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
