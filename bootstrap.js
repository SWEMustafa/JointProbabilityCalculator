(() => {
    const loadScript = (src, options = {}) => {
        const script = document.createElement('script');
        script.src = src;
        Object.assign(script, options);
        document.head.appendChild(script);
    };

    window.va = window.va || function () {
        (window.vaq = window.vaq || []).push(arguments);
    };
    loadScript('/_vercel/insights/script.js', { defer: true });

    const adSlots = document.querySelectorAll('.adsbygoogle');
    if (adSlots.length > 0) {
        loadScript(
            'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3219678174256241',
            { async: true, crossOrigin: 'anonymous' }
        );

        adSlots.forEach(() => {
            (window.adsbygoogle = window.adsbygoogle || []).push({});
        });
    }
})();
