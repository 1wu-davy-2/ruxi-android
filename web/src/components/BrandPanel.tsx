export function BrandPanel() {
  return (
    <section className="brand" aria-labelledby="brand-title">
      <p className="eyebrow">RU XI · 云端账号中心</p>
      <h1 className="brand__title" id="brand-title">
        入戏
      </h1>
      <p className="brand__tagline">先把账号安顿好，再谈入戏。</p>
      <ul className="brand__points">
        <li className="point">
          <span className="point__dot" aria-hidden="true" />
          <div>
            <strong className="point__k">成人向</strong>
            <span className="point__v">仅面向 18 岁以上用户，注册第一步就核验年龄。</span>
          </div>
        </li>
        <li className="point">
          <span className="point__dot" aria-hidden="true" />
          <div>
            <strong className="point__k">私密</strong>
            <span className="point__v">邮箱与手机号只用于登录校验，不会出现在任何公开页面。</span>
          </div>
        </li>
        <li className="point">
          <span className="point__dot" aria-hidden="true" />
          <div>
            <strong className="point__k">本地优先</strong>
            <span className="point__v">登录凭证只留在内存里，刷新页面会重新核验一次身份。</span>
          </div>
        </li>
      </ul>
    </section>
  )
}
