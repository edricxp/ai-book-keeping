import 'dotenv/config';
import { GoogleGenerativeAI } from '@google/genai';

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    amount: { type: 'NUMBER', description: '从文本中解析出的金额。' },
    category: { type: 'STRING', description: '从预设列表中选择的最匹配分类。' },
    note: { type: 'STRING', description: '基于文本内容的简洁备注，长度不超过10个中文字符。' }
  },
  required: ['amount', 'category', 'note']
};

const SYSTEM_PROMPT = `你是专业的财务记账 AI 助手。请严格遵循以下要求：
1. 解析用户文本中的金额，使用数字表示。如果无法解析，填 0。
2. 从以下分类列表中选择最匹配的一个：餐饮、交通、购物、住房、医疗、学习、商务招待、投资、人情往来、其他。
3. 根据内容生成一句不超过 10 个中文字符的备注。
4. 严格按照输出 JSON Schema 返回数据。`;

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
    });
    req.on('end', () => {
      if (!data) {
        return resolve({});
      }
      try {
        resolve(JSON.parse(data));
      } catch (error) {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    return;
  }

  try {
    const body = await parseJsonBody(req);
    const { text } = body;

    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Missing "text" in request body.' });
      return;
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: 'gemini-2.5-pro',
      systemInstruction: SYSTEM_PROMPT,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA
      }
    });

    const result = await model.generateContent({
      contents: [
        {
          role: 'user',
          parts: [{ text }]
        }
      ]
    });

    const raw = result?.response?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      throw new Error('Gemini response is empty.');
    }

    const payload = JSON.parse(raw);
    res.status(200).json(payload);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
