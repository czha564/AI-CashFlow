import React, { useMemo, useRef, useState } from "react";

function getParams() {
  const sp = new URLSearchParams(window.location.search);
  return {
    sid: sp.get("sid") || "",
    t: sp.get("t") || "",
  };
}

export function MobileUploadPage() {
  const { sid, t } = useMemo(getParams, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");

  // 用 ref 控制 input（需要时再重置），避免 iOS Safari 异步时清空导致丢文件
  const inputRef = useRef<HTMLInputElement | null>(null);

  // async function uploadFile(file: File) {
  //   // ✅ 关键：使用相对路径，让前端 dev server 通过 proxy 转发到后端
  //   // 不要拼 localhost / 127.0.0.1 / 固定 IP，否则手机环境会失败
  //   const url = `/api/mobile-upload/sessions/${encodeURIComponent(
  //     sid
  //   )}/upload?token=${encodeURIComponent(t)}`;

  //   const fd = new FormData();
  //   fd.append("file", file); // 确保后端是 multer.single("file")

  //   const res = await fetch(url, { method: "POST", body: fd });
  //   if (!res.ok) throw new Error(await res.text());
  //   return res.json();
  // }

  async function uploadFile(file: File) {
    // 不再带 ?token=
    const url = `/api/mobile-upload/sessions/${encodeURIComponent(sid)}/upload`;

    const fd = new FormData();
    fd.append("file", file);

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${t}`, // ✅ 关键：Bearer token
      },
      body: fd,
    });

    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }



  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    // ✅ 第一时间拿到 file（非常重要：避免后续 setState / await 导致 iOS 丢失）
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setErr("");
      setMsg("");

      if (!sid || !t) {
        setErr("Missing sid or token in URL");
        return;
      }

      setBusy(true);
      setMsg("Uploading...");

      // 可选：简单类型提示（不阻断）
      // console.log("picked", file.name, file.type, file.size);

      await uploadFile(file);

      setMsg("Uploaded. Processing...");
    } catch (e: any) {
      setErr(e?.message || "Upload failed");
      setMsg("");
    } finally {
      setBusy(false);

      // ✅ 不要用 e.target.value = ""（iOS Safari 容易出问题）
      // 如果你确实要允许“重复选同一个文件”，用 ref 在上传完成后再重置
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <div style={{ padding: 16 }}>
      <h2>Mobile Contract Upload</h2>

      <p style={{ opacity: 0.8 }}>
        Session: {sid ? sid.slice(0, 10) + "..." : "(missing)"}
      </p>

      <input
        ref={inputRef}
        type="file"
        // ✅ iOS 相机经常是 HEIC/HEIF，用 image/* 最稳
        // PDF 也允许
        accept="image/*,application/pdf"
        // ✅ 尽量调用相机（iOS/Android 行为不完全一致，但这是最通用写法）
        capture="environment"
        onChange={onPickFile}
        disabled={busy}
      />

      {msg && <p>{msg}</p>}
      {err && <p style={{ color: "red" }}>{err}</p>}

      <p style={{ marginTop: 10, fontSize: 12, opacity: 0.65 }}>
        Tip: If upload fails on Android, ensure your frontend proxies /api to backend and backend listens on 0.0.0.0.
      </p>
    </div>
  );
}

