"""TF-IDF + Cosine Similarity Retrieval-Augmented Generation (RAG) over Squat Biomechanics Literature.

Curated Vietnamese knowledge chunks grounded in peer-reviewed sports science:
- Schoenfeld, B. J. (2010). Squatting kinematics and kinetics and their application to exercise performance. JSCR (NSCA).
- Myer, G. D., et al. (2014/2015). The Back Squat: A Proposed Assessment of Functional Deficits and Technical Factors That Limit Performance (Part 1 & Part 2). SCJ (NSCA).
- Sánchez-Medina, L., & González-Badillo, J. J. (2011). Velocity loss as an indicator of neuromuscular fatigue during resistance training. MSSE.
- NSCA Essentials of Strength Training and Conditioning (4th Ed.).
"""
from __future__ import annotations

from functools import lru_cache
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

BIOMECHANICS_CORPUS: tuple[dict[str, str], ...] = (
    {
        "id": "kb_01_depth_mechanics",
        "topic": "squat_depth",
        "title": "Cơ chế độ sâu góc gối tại điểm đáy (Squat Depth)",
        "keywords": "độ sâu gối nông insufficient_depth 100 độ đùi song song hạ hông",
        "content": (
            "Trong góc quay ngang hông 90°, góc trong khớp gối càng nhỏ nghĩa là Squat càng sâu. "
            "Ngưỡng tham chiếu thử nghiệm <= 100° tương đương vùng đùi gần song song sàn, giúp kích hoạt cân bằng cơ tứ đầu đùi (quadriceps) và cơ mông lớn (gluteus maximus)."
        ),
        "drill": "Goblet Squat dừng đáy 2 giây (3 hiệp × 8 rep) hoặc Box Squat chạm nhẹ ghế thấp ngang gối.",
        "citation": "Schoenfeld (2010), JSCR & Myer et al. (2014), NSCA",
    },
    {
        "id": "kb_02_goblet_pause_drill",
        "topic": "squat_depth",
        "title": "Bài bổ trợ Goblet Pause Squat cải thiện cảm nhận điểm đáy",
        "keywords": "bài bổ trợ squat nông goblet pause dừng đáy box squat độ sâu",
        "content": (
            "Ôm tạ nhẹ trước ngực đóng vai trò đối trọng (counterbalance), cho phép người tập hạ hông sâu hơn mà không bị ngã ra sau. "
            "Dừng 2 giây ở điểm đáy giúp hệ thần kinh cơ ghi nhớ biên độ sâu an toàn và triệt tiêu quán tính nhún bật ở đáy."
        ),
        "drill": "Ôm tạ 6–12 kg sát ngực, hạ 3 giây, giữ yên 2 giây tại đáy, đẩy lên 1 giây (3 hiệp × 8 rep, nghỉ 90s).",
        "citation": "Myer et al. (2015), NSCA Targeted Training Techniques (SCJ)",
    },
    {
        "id": "kb_03_trunk_lean_lumbar",
        "topic": "trunk_lean",
        "title": "Độ ngả thân trên và lực cắt cột sống thắt lưng (Forward Trunk Lean)",
        "keywords": "đổ thân về trước ngả lưng excessive_trunk_lean 45 độ đau lưng dưới gập người",
        "content": (
            "Khi góc nghiêng thân trên so với trục thẳng đứng vượt ngưỡng tham chiếu 45°, cánh tay đòn trọng lực lên vùng thắt lưng tăng mạnh, "
            "làm tăng lực cắt (shear force) lên cột sống và giảm hiệu suất truyền lực từ chân lên thân."
        ),
        "drill": "Kết hợp gồng bụng áp lực ổ bụng (360° Bracing), mở lồng ngực và tập Goblet Squat hoặc Front Squat nhẹ.",
        "citation": "Schoenfeld (2010), JSCR",
    },
    {
        "id": "kb_04_ankle_dorsiflexion",
        "topic": "ankle_mobility",
        "title": "Hạn chế gập lưng cổ chân gây đổ người bù trừ (Ankle Dorsiflexion Deficit)",
        "keywords": "cổ chân cứng nhón gót đổ người ankle dorsiflexion giãn cổ chân chạm tường",
        "content": (
            "Khi biên độ gập cổ chân (ankle dorsiflexion) hạn chế, đầu gối không thể tiến tự nhiên qua mũi chân ở pha hạ, "
            "buộc cơ thể phải đẩy hông ra sau và gập thân trên quá mức về trước để giữ trọng tâm không ngã ngửa."
        ),
        "drill": "Bài Knee-to-Wall (đẩy gối chạm tường cách chân tường 8–10 cm, giữ gót sát sàn) 2 hiệp × 12 lần mỗi bên trước buổi Squat.",
        "citation": "Myer et al. (2014/2015), NSCA Back Squat Assessment",
    },
    {
        "id": "kb_05_trunk_shin_parallelism",
        "topic": "alignment",
        "title": "Nguyên lý song song trục thân và ống chân (Trunk-to-Shin Parallelism)",
        "keywords": "song song thân ống chân trunk_dominant shin_dominant alignment lệch trục",
        "content": (
            "Ở tư thế Squat cân bằng nhìn từ bên hông, độ nghiêng thân trên và độ nghiêng ống chân tại điểm đáy thường gần song song nhau (chênh lệch <= 12°). "
            "Nếu thân nghiêng lớn hơn ống chân trên 12° (trunk_dominant), người tập đang thiên về gập hông kiểu Good-Morning."
        ),
        "drill": "Squat kê gót nhẹ 1–2 cm với nhịp chậm 3-1-1, tập trung mở ngực và cho phép gối tiến theo hướng mũi chân.",
        "citation": "Myer et al. (2014), NSCA Back Squat Assessment",
    },
    {
        "id": "kb_06_heel_elevated_squat",
        "topic": "alignment",
        "title": "Kỹ thuật kê gót nhẹ (Heel-Elevated Squat) hỗ trợ trục thân thẳng",
        "keywords": "kê gót đĩa tạ giày cử tạ heel elevated lưng thẳng cổ chân cứng",
        "content": (
            "Kê cao gót chân 1–2 cm (bằng đĩa tạ mỏng hoặc giày đế cứng) giúp bù trừ tạm thời độ cứng cổ chân, "
            "giúp ống chân nghiêng về trước dễ hơn và giữ thân trên thẳng đứng hơn ngay lập tức trong khi vẫn tập giãn cổ chân dài hạn."
        ),
        "drill": "Heel-Elevated Goblet Squat: kê gót 1.5 cm, 3 hiệp × 8 rep ở nhịp 3-1-1.",
        "citation": "Myer et al. (2015), Strength and Conditioning Journal (NSCA)",
    },
    {
        "id": "kb_07_core_bracing_iap",
        "topic": "core_stability",
        "title": "Kỹ thuật hít thở gồng bụng 360° (Intra-Abdominal Pressure Bracing)",
        "keywords": "hít thở gồng bụng bracing core ổn định cột sống mở ngực",
        "content": (
            "Trước mỗi rep Squat, hít sâu bằng bụng mở rộng 360° quanh thành bụng – lưng dưới và khóa chặt cơ trung tâm (bracing) suốt pha hạ xuống "
            "và qua điểm đáy, chỉ thở ra khi đã đẩy qua điểm khó nhất (sticking point)."
        ),
        "drill": "Dead Bug hoặc Front Plank gồng bụng thở kiểm soát 3 hiệp × 30 giây trong phần khởi động.",
        "citation": "NSCA Essentials of Strength Training and Conditioning (4th Ed.)",
    },
    {
        "id": "kb_08_good_morning_squat",
        "topic": "ascent_fault",
        "title": "Lỗi hông bắn lên trước vai khi đứng dậy (Good-Morning Squat)",
        "keywords": "hông nâng trước vai good morning đẩy lên đổ người yếu đùi trước",
        "content": (
            "Khi bắt đầu đẩy lên từ đáy, nếu hông nâng nhanh hơn vai làm góc ngả thân tăng vọt, nguyên nhân thường do cơ tứ đầu đùi (quadriceps) "
            "mỏi hoặc mất kiểm soát cơ lưng ngực, khiến cơ thể đẩy tải sang chuỗi cơ sau."
        ),
        "drill": "Nhắc cue 'Đẩy ngực và vai lên cùng lúc với hông'; tập Tempo Squat 3-1-1 với mức tạ vừa sức.",
        "citation": "Myer et al. (2014/2015), NSCA",
    },
    {
        "id": "kb_09_tempo_and_smoothness",
        "topic": "tempo_control",
        "title": "Kiểm soát nhịp độ (Tempo) và độ mượt chuyển động (Smoothness)",
        "keywords": "tempo tốc độ hạ xuống nhanh giật cục độ mượt smoothness kiểm soát",
        "content": (
            "Hạ người rơi tự do quá nhanh (< 0.8 giây) dễ gây mất ổn định ở đáy và làm giảm điểm độ mượt (smoothness score tính từ gia tốc góc). "
            "Pha hạ có kiểm soát 1.5–3.0 giây giúp tích lũy sức căng cơ an toàn và giữ quỹ đạo khớp ổn định."
        ),
        "drill": "Tempo Squat 3-1-1: đếm thầm 3 giây khi hạ xuống, dừng 1 giây ở đáy, đẩy lên dứt khoát 1 giây.",
        "citation": "Schoenfeld (2010), JSCR & NSCA",
    },
    {
        "id": "kb_10_fatigue_velocity_loss",
        "topic": "fatigue",
        "title": "Suy giảm vận tốc đẩy lên và dấu hiệu mỏi thần kinh cơ cuối set",
        "keywords": "mỏi cuối set giảm tốc độ concentric velocity fatigue nghỉ giữa hiệp",
        "content": (
            "Khi vận tốc góc pha đẩy lên (concentric velocity) ở rep cuối giảm trên 15% so với rep đầu hoặc thân người trôi về trước >= 6–8°, "
            "đó là dấu hiệu mỏi thần kinh cơ làm tăng nguy cơ biến dạng kỹ thuật ở các rep cuối."
        ),
        "drill": "Dừng hiệp khi kỹ thuật bắt đầu biến dạng; nghỉ đủ 90–120 giây (hoặc 2–3 phút nếu tạ nặng) giữa các hiệp.",
        "citation": "Sánchez-Medina & González-Badillo (2011), MSSE & NSCA",
    },
    {
        "id": "kb_11_rep_consistency_cv",
        "topic": "consistency",
        "title": "Độ đồng đều giữa các rep (Coefficient of Variation - CV%)",
        "keywords": "độ đều ổn định biến thiên cv% rep không đều lúc nông lúc sâu",
        "content": (
            "Hệ số biến thiên độ sâu gối (CV%) dưới 5–6% phản ánh khả năng kiểm soát vận động (motor control) ổn định giữa các rep. "
            "Nếu CV% cao (> 8%), người tập nên ưu tiên chuẩn hóa biên độ ở mức tạ nhẹ trước khi tăng tạ."
        ),
        "drill": "Box Squat chạm nhẹ điểm mốc cố định (ghế/bục) 3 hiệp × 8 rep để chuẩn hóa độ sâu đồng nhất mọi rep.",
        "citation": "NSCA Motor Learning & Technique Guidelines",
    },
    {
        "id": "kb_12_hip_mobility_warmup",
        "topic": "warmup",
        "title": "Quy trình khởi động động (Dynamic Warm-up) 5 phút trước khi Squat",
        "keywords": "khởi động trước buổi tập warmup giãn hông cổ chân chuẩn bị squat",
        "content": (
            "Khởi động động 5 phút giúp tăng dịch khớp, mở biên độ gập hông – cổ chân và kích hoạt cơ mông – core trước khi vào hiệp chính, "
            "giúp đạt độ sâu chuẩn ngay từ Rep 1."
        ),
        "drill": "1) Đẩy gối chạm tường 10 lần/bên → 2) Ngồi xổm sâu giữ trụ mở hông (Prying Goblet Squat) 30s → 3) Glute Bridge 12 lần.",
        "citation": "NSCA Dynamic Warm-Up Protocol",
    },
    {
        "id": "kb_13_progression_solid_form",
        "topic": "progression",
        "title": "Cách nâng độ khó khi kỹ thuật Squat đã ổn định đạt ngưỡng",
        "keywords": "tăng độ khó nâng tạ tiến bộ kỹ thuật tốt rồi làm gì tiếp theo",
        "content": (
            "Khi bạn duy trì điểm Form >= 85/100 với 100% rep đạt ngưỡng độ sâu và ngả thân qua 2–3 buổi liên tiếp, "
            "bạn có thể tăng dần thử thách theo nguyên tắc quá tải tăng tiến (Progressive Overload) một cách có kiểm soát."
        ),
        "drill": "Tăng thêm 1–2 rep mỗi hiệp, tăng chậm thời gian hạ (Tempo 3-2-1), hoặc tăng mức tạ nhỏ 2.5–5% trong khi giữ nguyên điểm Form.",
        "citation": "NSCA Essentials of Strength Training and Conditioning",
    },
    {
        "id": "kb_14_camera_angle_bias",
        "topic": "measurement_limits",
        "title": "Sai số hình chiếu 2D khi góc quay không vuông góc bên hông (90°)",
        "keywords": "góc quay chéo chính diện sai số camera 2d side_90deg diagonal front",
        "content": (
            "Hệ thống đo góc khớp trên mặt phẳng ảnh 2D nên chuẩn xác nhất khi camera đặt ngang tầm hông vuông góc 90° cách 2–3 m. "
            "Nếu quay góc chéo (~45°) hoặc chính diện (0°), phép chiếu phối cảnh sẽ làm góc gối đo được lớn hơn hoặc nhỏ hơn góc giải phẫu thật."
        ),
        "drill": "Đặt điện thoại lên giá đỡ ngang tầm hông, vuông góc 90° với hướng mặt của người tập và lấy trọn từ đầu tới bàn chân.",
        "citation": "AI Biomechanics Coach Measurement Protocol",
    },
    {
        "id": "kb_15_visibility_and_occlusion",
        "topic": "measurement_limits",
        "title": "Giới hạn độ tin cậy khi bị che khuất khớp hoặc thiếu khung xương",
        "keywords": "che khuất mất khớp partial coverage low visibility cần xem lại độ tin cậy",
        "content": (
            "Khi đĩa tạ, giá đỡ hoặc ánh sáng yếu che khuất vai, hông, gối, cổ chân (visibility < 0.5), hệ thống không tự bịa số đo mà gắn cờ "
            "'Cần xem lại' (needs_review) hoặc bỏ qua đánh giá ngưỡng ở rep đó để đảm bảo trung thực khoa học."
        ),
        "drill": "Quay ở nơi đủ sáng, mặc trang phục gọn tương phản với nền và đặt máy ở phía không bị bánh tạ che khớp hông – gối.",
        "citation": "AI Biomechanics Coach Quality Gate Specification",
    },
    {
        "id": "kb_16_safety_disclaimer",
        "topic": "safety",
        "title": "Giới hạn an toàn tập luyện và biên độ cá nhân hóa",
        "keywords": "đau gối đau lưng chấn thương y khoa an toàn biên độ cơ địa",
        "content": (
            "Tỷ lệ chiều dài xương đùi (femur) so với thân trên của mỗi người khác nhau nên độ ngả thân tự nhiên có thể chênh lệch nhẹ. "
            "Các ngưỡng 100° và 45° là mốc tham khảo kỹ thuật thử nghiệm, tuyệt đối không phải chẩn đoán y khoa; nếu thấy đau nhói khớp cần dừng tập và hỏi chuyên gia y tế."
        ),
        "drill": "Chỉ Squat trong biên độ không gây đau khớp; điều chỉnh độ rộng chân và góc mở mũi chân (15–30°) cho thoải mái nhất.",
        "citation": "Schoenfeld (2010), JSCR & Project III Non-Clinical Disclaimer",
    },
)


@lru_cache(maxsize=1)
def _build_tfidf_index() -> tuple[TfidfVectorizer, Any]:
    docs = [
        f"{item['title']} {item['keywords']} {item['topic']} {item['content']} {item['drill']}"
        for item in BIOMECHANICS_CORPUS
    ]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, lowercase=True)
    matrix = vectorizer.fit_transform(docs)
    return vectorizer, matrix


def retrieve_biomechanics_kb(query: str, *, top_k: int = 3) -> list[dict[str, Any]]:
    """Retrieve top-k relevant biomechanics chunks using TF-IDF Cosine Similarity."""
    safe_k = max(1, min(int(top_k or 3), 5))
    clean_q = (query or "").strip()
    if not clean_q:
        clean_q = "squat độ sâu gối độ ngả thân bài bổ trợ"

    vectorizer, matrix = _build_tfidf_index()
    q_vec = vectorizer.transform([clean_q])
    scores = (matrix @ q_vec.T).toarray().ravel()

    ranked_indices = np.argsort(-scores)
    results: list[dict[str, Any]] = []
    for idx in ranked_indices[:safe_k]:
        score = float(scores[idx])
        if score <= 0.0 and results:
            break
        item = BIOMECHANICS_CORPUS[int(idx)]
        results.append(
            {
                "id": item["id"],
                "topic": item["topic"],
                "title": item["title"],
                "content": item["content"],
                "drill": item["drill"],
                "citation": item["citation"],
                "relevance_score": round(score, 3),
            }
        )
    if not results:
        item = BIOMECHANICS_CORPUS[0]
        results.append(
            {
                "id": item["id"],
                "topic": item["topic"],
                "title": item["title"],
                "content": item["content"],
                "drill": item["drill"],
                "citation": item["citation"],
                "relevance_score": 0.0,
            }
        )
    return results
