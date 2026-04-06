import os
import uuid
import json
import re
import datetime
from flask import Flask, render_template, request, jsonify, send_file, Response
import anthropic
from docx import Document
from docx.shared import Pt, RGBColor, Inches, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

app = Flask(__name__)

RESEARCH_PROMPT = """あなたは専門的な市場調査アナリストです。以下の業種と地域について、包括的な市場調査レポートを作成してください。

業種: {industry}
地域: {region}

以下の5つのカテゴリーについて、詳細かつ具体的な情報を提供してください。各セクションは具体的な数値や事例を含めて記述してください。

## 1. 市場環境（マクロ・ミクロ環境）

### 市場規模と成長性
- 現在の市場規模（売上高・販売数・顧客数の推定値）
- 市場の年平均成長率（CAGR）
- 5年後・10年後の市場規模予測

### 市場のトレンド
- 業界内の主要トレンド（上位3〜5つ）
- 消費者行動の変化
- 新興技術やビジネスモデルの動向

### 外部環境要因（PEST分析）
- **政治・法律（Political）**: 規制、法律、政府政策の影響
- **経済（Economic）**: 景気動向、物価、消費者信頼感
- **社会・文化（Social）**: 人口動態、ライフスタイルの変化
- **技術（Technological）**: デジタル化・AI・自動化の影響

## 2. ターゲット層（顧客・消費者）

### 属性（デモグラフィック）
- 主要ターゲットの年齢層・性別比率
- 職業・所得レベル・居住地
- 家族構成・教育水準

### 心理・行動特性（サイコグラフィック）
- 価値観・ライフスタイルの特徴
- 趣味嗜好・情報収集行動
- 購買に影響する心理的要因

### 抱えている課題・ニーズ（ペインポイント）
- 主要なペインポイント（上位3〜5つ）
- 満たされていない潜在ニーズ
- 顧客が本当に求めているもの

### 購買行動プロセス
- 商品認知チャネル（SNS・検索・口コミ等）
- 比較検討の基準と方法
- 購入場所・方法（オンライン/オフライン比率）
- リピート購入の傾向とロイヤリティ形成

## 3. 競合他社分析

### 主要な競合と市場シェア
- ベンチマーク競合他社（上位3〜5社）の具体的な企業名
- 各社の推定市場シェアとポジショニング
- 市場構造（寡占・多数競合等）

### 競合の強みと弱み
- 製品・サービスの品質・スペック比較
- ブランド力と顧客ロイヤリティの評価
- 各競合の強み（差別化要因）
- 各競合の弱み（改善余地のある点）

### 競合のマーケティング戦略
- 価格設定戦略（プレミアム・コスト・バリュー等）
- 主要販売チャネルと流通戦略
- 広告・プロモーション施策の特徴
- 顧客獲得・維持戦略

## 4. 自社（製品・サービス）の市場評価

### 認知度とブランドイメージ
- ターゲット層における推定認知率
- ブランドに対するイメージ・連想ワード
- 競合比較したブランドポジション

### 利用状況と顧客満足度
- 利用率・継続率の目安
- 顧客が高く評価する点（強み）
- 顧客が不満に感じる点（改善点）
- NPS・満足度の目安

### 価格受容性
- 顧客が適正と感じる価格帯
- 価格感度（エラスティシティ）の評価
- プレミアム価格の受け入れ可能性

### スイッチング・ハードル
- 競合から自社への乗り換え障壁
- 自社から競合への流出リスク要因
- ロックイン要因と離脱防止策

## 5. 戦略的示唆（まとめ）

### 3C分析サマリー
- 顧客（Customer）: 本質的ニーズと購買意思決定要因
- 競合（Competitor）: 主要差別化ポイントと競争優位の源泉
- 自社（Company）: 活かすべき強みと克服すべき課題

### SWOT分析
- **強み（Strengths）**: 内部の競争優位
- **弱み（Weaknesses）**: 内部の改善点
- **機会（Opportunities）**: 外部の成長機会
- **脅威（Threats）**: 外部のリスク要因

### 戦略的推奨事項
1. 最優先取り組み施策
2. 中期的な戦略方向性
3. 長期的なポジショニング戦略

各セクションは具体的な数値・事例・固有名詞を含め、実際のビジネス意思決定に活用できるクオリティで記述してください。"""


def parse_markdown_to_docx(doc, content):
    """Parse markdown content and add to DOCX document."""
    lines = content.split('\n')
    i = 0
    while i < len(lines):
        line = lines[i]

        # Heading levels
        if line.startswith('## '):
            doc.add_heading(line[3:].strip(), level=1)
        elif line.startswith('### '):
            doc.add_heading(line[4:].strip(), level=2)
        elif line.startswith('#### '):
            doc.add_heading(line[5:].strip(), level=3)
        elif line.startswith('# '):
            doc.add_heading(line[2:].strip(), level=1)
        # Numbered list
        elif re.match(r'^\d+\.\s', line):
            text = re.sub(r'^\d+\.\s+', '', line)
            p = doc.add_paragraph(style='List Number')
            add_formatted_run(p, text)
        # Bullet list
        elif line.startswith('- ') or line.startswith('* '):
            text = line[2:].strip()
            p = doc.add_paragraph(style='List Bullet')
            add_formatted_run(p, text)
        # Horizontal rule
        elif line.strip() in ('---', '***', '___'):
            pass  # skip
        # Empty line
        elif line.strip() == '':
            pass  # skip blank lines
        # Regular paragraph
        else:
            if line.strip():
                p = doc.add_paragraph()
                add_formatted_run(p, line.strip())

        i += 1


def add_formatted_run(paragraph, text):
    """Add text to paragraph, handling **bold** and *italic* markdown."""
    # Pattern to split on bold (**text**) and italic (*text*)
    parts = re.split(r'(\*\*[^*]+\*\*|\*[^*]+\*)', text)
    for part in parts:
        if part.startswith('**') and part.endswith('**'):
            run = paragraph.add_run(part[2:-2])
            run.bold = True
        elif part.startswith('*') and part.endswith('*'):
            run = paragraph.add_run(part[1:-1])
            run.italic = True
        elif part:
            paragraph.add_run(part)


def set_heading_style(doc):
    """Set custom heading styles."""
    from docx.shared import RGBColor
    styles = doc.styles

    # Heading 1 - Dark blue
    h1 = styles['Heading 1']
    h1.font.size = Pt(16)
    h1.font.color.rgb = RGBColor(0x1F, 0x49, 0x7D)
    h1.font.bold = True

    # Heading 2 - Medium blue
    h2 = styles['Heading 2']
    h2.font.size = Pt(13)
    h2.font.color.rgb = RGBColor(0x2E, 0x74, 0xB5)
    h2.font.bold = True

    # Heading 3 - Gray
    h3 = styles['Heading 3']
    h3.font.size = Pt(11)
    h3.font.color.rgb = RGBColor(0x40, 0x40, 0x40)
    h3.font.bold = True

    # Normal body text
    normal = styles['Normal']
    normal.font.size = Pt(10.5)
    normal.font.name = 'Meiryo'

    # List Bullet
    try:
        lb = styles['List Bullet']
        lb.font.size = Pt(10.5)
    except Exception:
        pass


def create_docx(content, industry, region):
    """Generate a DOCX report from markdown content."""
    doc = Document()

    # Set page margins
    for section in doc.sections:
        section.top_margin = Cm(2.5)
        section.bottom_margin = Cm(2.5)
        section.left_margin = Cm(3.0)
        section.right_margin = Cm(2.5)

    set_heading_style(doc)

    # ── Title Page ──
    title_para = doc.add_paragraph()
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_run = title_para.add_run('市場調査レポート')
    title_run.bold = True
    title_run.font.size = Pt(24)
    title_run.font.color.rgb = RGBColor(0x1F, 0x49, 0x7D)

    doc.add_paragraph()  # spacer

    subtitle_para = doc.add_paragraph()
    subtitle_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle_run = subtitle_para.add_run(f'{industry}  ／  {region}')
    subtitle_run.bold = True
    subtitle_run.font.size = Pt(16)
    subtitle_run.font.color.rgb = RGBColor(0x2E, 0x74, 0xB5)

    doc.add_paragraph()
    doc.add_paragraph()

    meta_para = doc.add_paragraph()
    meta_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    meta_run = meta_para.add_run(f'作成日：{datetime.date.today().strftime("%Y年%m月%d日")}')
    meta_run.font.size = Pt(11)
    meta_run.font.color.rgb = RGBColor(0x60, 0x60, 0x60)

    doc.add_page_break()

    # ── Body content ──
    parse_markdown_to_docx(doc, content)

    # Save to temp file
    doc_id = str(uuid.uuid4())
    output_path = f'/tmp/{doc_id}.docx'
    doc.save(output_path)
    return doc_id


# ── Routes ──

@app.route('/')
def index():
    return render_template('index.html')


@app.route('/research', methods=['POST'])
def research():
    data = request.get_json()
    industry = (data.get('industry') or '').strip()
    region = (data.get('region') or '').strip()

    if not industry or not region:
        return jsonify({'error': '業種と地域を入力してください'}), 400

    client = anthropic.Anthropic()

    def generate():
        full_content = ''
        try:
            with client.messages.stream(
                model='claude-opus-4-6',
                max_tokens=8000,
                thinking={'type': 'adaptive'},
                messages=[{
                    'role': 'user',
                    'content': RESEARCH_PROMPT.format(industry=industry, region=region)
                }]
            ) as stream:
                for text in stream.text_stream:
                    full_content += text
                    payload = json.dumps({'type': 'text', 'content': text})
                    yield f'data: {payload}\n\n'

            # Generate DOCX after streaming completes
            doc_id = create_docx(full_content, industry, region)
            yield f'data: {json.dumps({"type": "done", "doc_id": doc_id})}\n\n'

        except anthropic.APIError as e:
            yield f'data: {json.dumps({"type": "error", "message": str(e)})}\n\n'
        except Exception as e:
            yield f'data: {json.dumps({"type": "error", "message": f"予期しないエラーが発生しました: {str(e)}"})}\n\n'

    return Response(
        generate(),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
            'Connection': 'keep-alive',
        }
    )


@app.route('/download/<doc_id>')
def download(doc_id):
    # Sanitize: only allow UUID characters
    if not re.fullmatch(r'[0-9a-f\-]{36}', doc_id):
        return jsonify({'error': 'Invalid document ID'}), 400

    doc_path = f'/tmp/{doc_id}.docx'
    if not os.path.exists(doc_path):
        return jsonify({'error': 'ドキュメントが見つかりません'}), 404

    return send_file(
        doc_path,
        as_attachment=True,
        download_name='market_research_report.docx',
        mimetype='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )


if __name__ == '__main__':
    app.run(debug=True, port=5000)
