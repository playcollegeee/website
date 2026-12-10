"use client";

import { useState } from "react";
import TeacherPicks from "../plans/TeacherPicks";

type T = { id: string; name: string; nickname: string | null };

// 授課老師複選（0034，2026-12-10）：依點選順序，第一位是主教老師，其他是協同／助教
// 用隱藏欄位 teacher_ids 送進 server action，順序就是點選順序
export default function ClassTeachers({ teachers, initial = [] }: { teachers: T[]; initial?: string[] }) {
  const [ids, setIds] = useState<string[]>(initial);
  const name = (id: string) => { const t = teachers.find((x) => x.id === id); return t ? t.nickname || t.name : ""; };
  return (
    <>
      <TeacherPicks teachers={teachers} value={ids} onChange={setIds} label="授課老師" />
      {ids.map((id) => <input key={id} type="hidden" name="teacher_ids" value={id} />)}
      <small>
        {ids.length === 0 ? "可以選好幾位；第一個點的是主教老師"
          : `主教：${name(ids[0])}${ids.length > 1 ? `　協同／助教：${ids.slice(1).map(name).join("、")}` : ""}`}
      </small>
    </>
  );
}
