// Game level data. Edit through the local level admin.
(function (global) {
  'use strict';
  global.DL = global.DL || {};
  global.DL.levels = [
  {
    "id": 1,
    "mode": "turn",
    "title": "代入极限与约化公因式",
    "cards": [
      "代入极限",
      "约化公因式"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "x^2 + 3*x - 1",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 9
      },
      {
        "expr": "(x^2 - 1)/(x - 1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      },
      {
        "expr": "(x^3 - 8)/(x - 2)",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 12
      }
    ]
  },
  {
    "id": 2,
    "mode": "turn",
    "title": "无穷大比较",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "ln(x)/x",
        "point": "x->inf",
        "varName": "n",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "x/(ln(x)^2)",
        "point": "x->inf",
        "varName": "n",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": "+inf"
      },
      {
        "expr": "e^x/x^4",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": "+inf"
      }
    ]
  },
  {
    "id": 3,
    "mode": "turn",
    "title": "分子有理化",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(sqrt(x + 1) - 1)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "sqrt(x^2 + x) - x",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      },
      {
        "expr": "(1 - sqrt(1 - x^2))/x^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 4,
    "mode": "turn",
    "title": "通分",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "1/(x - 2) - 4/(x^2 - 4)",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "1/(x - 1) - 2/(x^2 - 1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "1/x - 1/(x^2 + x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      }
    ]
  },
  {
    "id": 5,
    "mode": "turn",
    "title": "重要极限",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "sin(2*x)/(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(1 + 1/(3*x))^(3*x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2.718281828459045
      },
      {
        "expr": "(1 + 2*x)^(1/(3*x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1.9477340410546757
      }
    ]
  },
  {
    "id": 6,
    "mode": "turn",
    "title": "等价无穷小",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(e^x - 1)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "ln(1 + x)/sin(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(1 - cos(x))/(tan(2*x)^2)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.125
      }
    ]
  },
  {
    "id": 7,
    "mode": "turn",
    "title": "洛必达法则",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达"
    ],
    "hmax": 18,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(e^x - 1 - x)/x^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(x + ln(x))/(x - ln(x))",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "(e^x - e^(-x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 8,
    "mode": "turn",
    "title": "取对数",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "x^(1/x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "cos(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "((x + 3)/(x + 1))^x",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 7.38905609893065
      }
    ]
  },
  {
    "id": 9,
    "mode": "turn",
    "title": "泰勒展开",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 19,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(sin(x) - x)/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -0.16666666666666666
      },
      {
        "expr": "(cos(x) - e^(-x^2/2))/x^4",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -0.08333333333333333
      },
      {
        "expr": "(e^x - cos(x) - x - x^2)/(tan(x) - sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.3333333333333333
      }
    ]
  },
  {
    "id": 10,
    "mode": "turn",
    "title": "综合闯关",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 16,
    "stages": [
      1,
      2,
      3
    ],
    "monsters": [
      {
        "expr": "ln(1 + 2*x)/sin(3*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.6666666666666666
      },
      {
        "expr": "(cos(x) - e^(2*x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -2
      },
      {
        "expr": "(sqrt(1 + tan(x)) - sqrt(1 + sin(x)))/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "(1 - cos(x))/sin(x)^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "tan(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "(sqrt(1 + sin(x)^2) - 1)/(x*tan(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 11,
    "mode": "realtime",
    "title": "综合闯关 · 终局",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 16,
    "stages": [
      1,
      2,
      3
    ],
    "monsters": [
      {
        "expr": "(cos(x) - e^(2*x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -2
      },
      {
        "expr": "ln(1 + 2*x)/sin(3*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.6666666666666666
      },
      {
        "expr": "tan(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "(1 - cos(x))/sin(x)^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(sqrt(1 + tan(x)) - sqrt(1 + sin(x)))/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "(sqrt(1 + sin(x)^2) - 1)/(x*tan(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  }
];
})(typeof window !== 'undefined' ? window : globalThis);
// Next level id: 16
